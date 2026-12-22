import json
import os
import threading
import requests
import logging
import re
import html
import time
from datetime import datetime, timezone
from voidcompass.core.journal_files import journal_sort_key
from voidcompass.core.version import APP_VERSION

_EDSM_CREDIT_EVENTS = frozenset({
    "BuyExplorationData", "BuyMicroResources", "BuyTradeData",
    "CancelTaxi", "CommunityGoalReward", "CrewHire",
    "EngineerContribution", "FetchRemoteModule", "LoadGame",
    "MarketBuy", "MarketSell", "MissionAbandoned", "MissionCompleted",
    "MissionFailed", "ModuleBuy", "ModuleBuyAndStore", "ModuleRetrieve",
    "ModuleSell", "ModuleSellRemote", "ModuleTransfer", "NpcCrewPaidWage",
    "PayBounties", "PayFines", "PayLegacyFines", "PowerplaySalary",
    "RedeemVoucher", "RefuelAll", "RefuelPartial", "Repair", "RepairAll",
    "RestockVehicle", "Resurrect", "SearchAndRescue", "SellDrones",
    "SellExplorationData", "SellMicroResources", "SellShipOnRebuy",
    "MultiSellExplorationData",
    "ShipyardBuy", "ShipyardSell", "ShipyardTransfer",
})

# Events EDSM discards, plus high-frequency events VoidCompass handles through
# quieter authoritative snapshots. In particular, raw Cargo notifications stay
# filtered because queue_cargo_snapshot() sends the complete Cargo.json state.
_EDSM_DISCARD_EVENTS = frozenset({
    "AfmuRepairs", "AppliedToSquadron", "ApproachBody",
    "AsteroidCracked", "BookDropship", "CancelDropship",
    "CapShipBond", "CargoTransfer", "CarrierBankTransfer",
    "CarrierBuy", "CarrierCrewServices", "CarrierDecommission",
    "CarrierDepositFuel", "CarrierDockingPermission", "CarrierFinance",
    "CarrierJumpCancelled", "CarrierJumpRequest", "CarrierModulePack",
    "CarrierNameChange", "CarrierStats", "CarrierTradeOrder",
    "ChangeCrewRole", "ClearSavedGame", "CockpitBreached",
    "CollectItems", "ColonisationConstructionDepot",
    "ColonisationContribution", "Commander", "Continued", "Coriolis",
    "CreateSuitLoadout", "CrewLaunchFighter", "CrewMemberJoins",
    "CrewMemberQuits", "CrewMemberRoleChange", "DataScanned",
    "DatalinkScan", "DatalinkVoucher", "DisbandedSquadron",
    "DiscoveryScan", "Disembark", "DockFighter", "DockSRV",
    "DropItems", "DropshipDeploy", "EDDCommodityPrices", "EDDItemSet",
    "EDShipyard", "Embark", "EndCrewSession", "EngineerApply",
    "EngineerLegacyConvert", "EscapeInterdiction", "FSSBodySignals",
    "FSSSignalDiscovered", "FactionKillBond", "FighterDestroyed",
    "FighterRebuilt", "FileHeader", "Fileheader", "FuelScoop",
    "HeatDamage", "HeatWarning", "HullDamage", "InvitedToSquadron",
    "JetConeBoost", "JetConeDamage", "JoinedSquadron",
    "KickCrewMember", "LaunchDrone", "LaunchFighter", "LaunchSRV",
    "LeaveBody", "LoadoutEquipModule", "MassModuleStore",
    "MaterialDiscovered", "ModuleArrived", "ModuleInfo",
    "NavBeaconScan", "NewCommander", "PVPKill", "PowerplayMerits",
    "ProspectedAsteroid", "RebootRepair", "RepairDrone",
    "ReservoirReplenished", "SAASignalsFound", "SRVDestroyed",
    "ScanBaryCentre", "ScanOrganic", "Scanned",
    "SharedBookmarkToSquadron", "ShieldState", "ShipArrived",
    "ShipTargeted", "SquadronCreated", "SquadronStartup",
    "StartJump", "SuitLoadout", "SupercruiseDestinationDrop",
    "SupercruiseEntry", "SupercruiseExit", "SwitchSuitLoadout",
    "ShutDown", "Shutdown",
    "Music", "Screenshot",
    "ReceiveText", "SendText",
    "DockingRequested", "DockingGranted", "DockingDenied",
    "DockingCancelled", "DockingTimeout",
    "Market", "Shipyard", "Outfitting",
    "StoredModules",
    "ModuleBuy", "ModuleSell", "ModuleRetrieve", "ModuleStore",
    "ModuleSwap", "ModuleTransfer",
    "ShipyardBuy", "ShipyardNew", "ShipyardSell", "ShipyardTransfer",
    "Bounty", "RedeemVoucher", "CrimeVictim",
    "PowerplayCollect", "PowerplayDeliver", "PowerplayDefect", "PowerplayEnlist",
    "PowerplayFastTrack", "PowerplayJoin", "PowerplayLeave", "PowerplaySalary",
    "PowerplayVote", "PowerplayVoucher",
    "NpcCrewRank", "NpcCrewPaidWage", "CrewAssign", "CrewFire", "CrewHire",
    "Passengers", "PassengerManifest",
    "MissionAccepted", "MissionCompleted", "MissionFailed",
    "MissionAbandoned", "MissionRedirected",
    "CargoTransfer",
    "NavRoute", "NavRouteClear",
    "Status",
    "Mining_Refined", "Cargo", "EjectCargo",
}) - _EDSM_CREDIT_EVENTS

_BATCH_SIZE = 50          # send when queue reaches this many events
_FLUSH_INTERVAL_S = 5     # flush this many seconds after the last queued event
_RETRY_DELAYS = [30, 60, 120, 300]  # backoff (seconds) after consecutive send failures
_CARGO_SYNC_DEBOUNCE_S = 15
_CARGO_SYNC_MAX_WAIT_S = 120


class EDSMHandler:
    def __init__(self, config):
        self.config = config
        self.status = "ACTIVE"
        self._http_limiter = threading.BoundedSemaphore(6)
        self._session = requests.Session()

        self._queue_lock = threading.Lock()
        self._flush_timer = None
        self._retry_count = 0
        self._profile_generation = 0
        self._log_callback = None
        self._db_conn = None
        self._db_lock = None
        self._game_version = self.config.get("edsm_game_version", "")
        self._game_build = self.config.get("edsm_game_build", "")
        self._missing_game_version_warned = False
        self._cargo_timer = None
        self._pending_cargo_inventory = None
        self._pending_cargo_vessel = "Ship"
        self._pending_cargo_signature = None
        self._pending_cargo_since = 0.0
        self._last_cargo_signature = None
        self._fleet_sync_generation = None

    def set_log_callback(self, callback):
        """Wire up a function(tag, msg, severity) to post feed entries on upload."""
        self._log_callback = callback

    def set_db(self, conn, lock):
        """Wire up the shared DB connection. Call this after init_db()."""
        self._db_conn = conn
        self._db_lock = lock
        with self._db_lock:
            count = self._db_conn.execute("SELECT COUNT(*) FROM edsm_queue").fetchone()[0]
        if count > 0:
            logging.info(f"EDSM: {count} unsent event(s) found from last session")
            if self._log_callback:
                self._log_callback("EDSM", f"Recovered {count} unsent event(s) from last session", "WARN")
            self._arm_flush(immediate=True)

    def prepare_profile_switch(self):
        """Invalidate queued background work before the outgoing DB is closed."""
        with self._queue_lock:
            self._profile_generation += 1
            if self._flush_timer is not None:
                try:
                    self._flush_timer.cancel()
                except Exception:
                    pass
                self._flush_timer = None
            if self._cargo_timer is not None:
                try:
                    self._cargo_timer.cancel()
                except Exception:
                    pass
                self._cargo_timer = None
            self._pending_cargo_inventory = None
            self._pending_cargo_signature = None
            self._pending_cargo_since = 0.0
            self._last_cargo_signature = None
            self._fleet_sync_generation = None
            self._retry_count = 0

    def switch_profile(self, config, conn, lock):
        """Move uploads and cached credentials to a new commander database."""
        self.prepare_profile_switch()
        self.config = config
        self._game_version = str(config.get("edsm_game_version") or "")
        self._game_build = str(config.get("edsm_game_build") or "")
        self._missing_game_version_warned = False
        self.set_db(conn, lock)

    def set_game_version(self, game_version, game_build):
        """Record the live Elite game version/build required by EDSM uploads."""
        if game_version:
            self._game_version = str(game_version)
            self.config["edsm_game_version"] = self._game_version
        if game_build:
            self._game_build = str(game_build)
            self.config["edsm_game_build"] = self._game_build
        if self._game_version and self._game_build:
            self._missing_game_version_warned = False

    @staticmethod
    def _cargo_signature(inventory, vessel):
        """Return an order-independent identity for one complete cargo state."""
        items = [dict(item) for item in (inventory or []) if isinstance(item, dict)]
        encoded = sorted(
            json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
            for item in items
        )
        return json.dumps(
            {"vessel": str(vessel or "Ship"), "inventory": encoded},
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        )

    def is_credit_event(self, event_name):
        return event_name in _EDSM_CREDIT_EVENTS

    # ------------------------------------------------------------------
    # Upload queue helpers
    # ------------------------------------------------------------------

    def queue_journal_event(self, raw_event, system_name=None, system_coords=None, system_address=None):
        """Persist a journal event to the DB queue for upload to EDSM."""
        if not self._db_conn:
            return
        if not self.config.get("edsm_upload_enabled"):
            return
        if not self.config.get("edsm_cmdr_name", "").strip():
            return
        if not self.config.get("edsm_api_key", "").strip():
            return
        if not self._game_version or not self._game_build:
            if self._log_callback and not self._missing_game_version_warned:
                self._missing_game_version_warned = True
                self._log_callback("EDSM", "Upload skipped: game version/build not detected yet", "WARN")
            return

        from voidcompass.services.eddn_upload import live_game
        if not live_game(self._game_version):
            return
        ev_name = raw_event.get("event", "")
        if ev_name in _EDSM_DISCARD_EVENTS:
            return

        if ev_name in ("FSDJump", "Location", "CarrierJump"):
            system_name = raw_event.get("StarSystem") or system_name
            system_coords = raw_event.get("StarPos") or system_coords
            system_address = raw_event.get("SystemAddress") or system_address

        enriched = {key: value for key, value in raw_event.items() if not str(key).startswith("_")}     # our own notes stay here
        if system_name:
            enriched["_systemName"] = system_name
        if system_address is not None:
            enriched["_systemAddress"] = system_address
        if system_coords:
            enriched["_systemCoordinates"] = system_coords

        try:
            with self._db_lock:
                self._db_conn.execute(
                    "INSERT INTO edsm_queue (queued_ts, event_json) VALUES (?, ?)",
                    (time.time(), json.dumps(enriched)),
                )
                self._db_conn.commit()
        except Exception as e:
            logging.warning(f"EDSM: failed to queue event: {e}")
            return

        self._arm_flush()

    def queue_cargo_snapshot(self, inventory, vessel="Ship"):
        """Debounce and upload the authoritative Cargo.json state to EDSM.

        Elite emits frequent Cargo journal notifications without the inventory.
        Those remain on the normal discard list; this path sends one complete,
        settled snapshot instead, including an empty inventory when the hold is
        cleared.
        """
        normalized = [dict(item) for item in (inventory or []) if isinstance(item, dict)]
        vessel = str(vessel or "Ship")
        signature = self._cargo_signature(normalized, vessel)
        now = time.monotonic()

        with self._queue_lock:
            if signature == self._last_cargo_signature:
                return False
            if signature == self._pending_cargo_signature:
                return False

            self._pending_cargo_inventory = normalized
            self._pending_cargo_vessel = vessel
            self._pending_cargo_signature = signature
            if not self._pending_cargo_since:
                self._pending_cargo_since = now

            if self._cargo_timer is not None:
                self._cargo_timer.cancel()
                self._cargo_timer = None

            elapsed = max(0.0, now - self._pending_cargo_since)
            delay = 0.0 if elapsed >= _CARGO_SYNC_MAX_WAIT_S else _CARGO_SYNC_DEBOUNCE_S
            generation = self._profile_generation
            timer = threading.Timer(delay, self._flush_pending_cargo, args=(generation,))
            timer.daemon = True
            self._cargo_timer = timer
        timer.start()
        return True

    def _flush_pending_cargo(self, generation):
        with self._queue_lock:
            if generation != self._profile_generation:
                return
            inventory = self._pending_cargo_inventory
            vessel = self._pending_cargo_vessel
            signature = self._pending_cargo_signature
            self._cargo_timer = None
            self._pending_cargo_inventory = None
            self._pending_cargo_signature = None
            self._pending_cargo_since = 0.0

        if inventory is None or signature is None:
            return

        event = {
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "event": "Cargo",
            "Vessel": vessel,
            "Count": sum(max(0, int(item.get("Count", 0) or 0)) for item in inventory),
            "Inventory": inventory,
        }
        if self._queue_prepared_event(event):
            with self._queue_lock:
                if generation == self._profile_generation:
                    self._last_cargo_signature = signature

    def _queue_prepared_event(self, event):
        """Persist an already validated EDSM event, bypassing journal filtering."""
        if not self._db_conn:
            return False
        if not self.config.get("edsm_upload_enabled"):
            return False
        if not self.config.get("edsm_cmdr_name", "").strip():
            return False
        if not self.config.get("edsm_api_key", "").strip():
            return False
        if not self._game_version or not self._game_build:
            if self._log_callback and not self._missing_game_version_warned:
                self._missing_game_version_warned = True
                self._log_callback("EDSM", "Cargo sync waiting for game version/build", "WARN")
            return False
        try:
            with self._db_lock:
                self._db_conn.execute(
                    "INSERT INTO edsm_queue (queued_ts, event_json) VALUES (?, ?)",
                    (time.time(), json.dumps(event)),
                )
                self._db_conn.commit()
        except Exception as e:
            logging.warning(f"EDSM: failed to queue cargo snapshot: {e}")
            return False
        self._arm_flush()
        return True

    def flush_upload_queue(self):
        """Force an immediate flush — call this on system jumps."""
        self._arm_flush(immediate=True)

    def _arm_flush(self, immediate=False, delay=None, expected_generation=None):
        with self._queue_lock:
            if expected_generation is not None and expected_generation != self._profile_generation:
                return
            if self._flush_timer is not None:
                if not immediate and delay is None:
                    return  # existing timer is fine
                self._flush_timer.cancel()
                self._flush_timer = None
            if delay is None:
                delay = 0 if immediate else _FLUSH_INTERVAL_S
            t = threading.Timer(delay, self._do_flush)
            t.daemon = True
            self._flush_timer = t
        t.start()

    # ------------------------------------------------------------------
    # Historical backfill
    # ------------------------------------------------------------------

    def run_backfill(self, journal_path):
        """Queue all unprocessed historical journal events. Runs in background."""
        if not self._db_conn:
            return
        if not self.config.get("edsm_upload_enabled"):
            return
        if not self.config.get("edsm_cmdr_name", "").strip():
            return
        if not self.config.get("edsm_api_key", "").strip():
            return
        with self._queue_lock:
            generation = self._profile_generation
            db_conn = self._db_conn
            db_lock = self._db_lock
        threading.Thread(
            target=self._do_backfill,
            args=(journal_path, generation, db_conn, db_lock),
            daemon=True,
        ).start()

    def sync_latest_fleet_snapshot(self, journal_path):
        """Queue the newest StoredShips snapshot once for this profile.

        Older VoidCompass builds discarded this EDSM-supported event, so an
        ordinary live-only fix would leave an existing fleet wrong until the
        commander next opened a shipyard. This bounded background repair reads
        backwards only until it finds the newest authoritative snapshot.
        """
        if not self._db_conn or not self.config.get("edsm_upload_enabled"):
            return False
        if not self.config.get("edsm_cmdr_name", "").strip():
            return False
        if not self.config.get("edsm_api_key", "").strip():
            return False
        if not self._game_version or not self._game_build:
            return False
        if not journal_path or not os.path.isdir(journal_path):
            return False
        with self._queue_lock:
            generation = self._profile_generation
            if self._fleet_sync_generation == generation:
                return False
            self._fleet_sync_generation = generation
            db_conn = self._db_conn
            db_lock = self._db_lock
        threading.Thread(
            target=self._sync_latest_fleet_snapshot,
            args=(journal_path, generation, db_conn, db_lock),
            name="edsm-fleet-snapshot",
            daemon=True,
        ).start()
        return True

    def _sync_latest_fleet_snapshot(self, journal_path, generation, db_conn, db_lock):
        try:
            filenames = sorted(
                (
                    name for name in os.listdir(journal_path)
                    if name.startswith("Journal.") and name.endswith(".log")
                ),
                key=lambda name: os.path.getmtime(os.path.join(journal_path, name)),
                reverse=True,
            )
            snapshot = None
            for filename in filenames[:80]:
                if generation != self._profile_generation:
                    return
                path = os.path.join(journal_path, filename)
                try:
                    with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                        lines = handle.readlines()
                except OSError:
                    continue
                for line in reversed(lines):
                    if '"StoredShips"' not in line:
                        continue
                    try:
                        candidate = json.loads(line)
                    except (TypeError, ValueError):
                        continue
                    if candidate.get("event") == "StoredShips":
                        snapshot = candidate
                        break
                if snapshot is not None:
                    break
            if snapshot is None or generation != self._profile_generation:
                return

            stamp = str(snapshot.get("timestamp") or "unknown")
            marker = f"__fleet_snapshot__:{stamp}"
            with db_lock:
                if db_conn.execute(
                    "SELECT 1 FROM edsm_backfill WHERE journal_file = ?", (marker,),
                ).fetchone():
                    return
                enriched = dict(snapshot)
                if snapshot.get("StarSystem"):
                    enriched["_systemName"] = snapshot["StarSystem"]
                if snapshot.get("MarketID") is not None:
                    enriched["_marketId"] = snapshot["MarketID"]
                db_conn.execute(
                    "INSERT INTO edsm_queue (queued_ts, event_json) VALUES (?, ?)",
                    (time.time(), json.dumps(enriched)),
                )
                db_conn.execute(
                    "INSERT INTO edsm_backfill (journal_file, backfilled_ts) VALUES (?, ?)",
                    (marker, time.time()),
                )
                db_conn.commit()

            ships = len(snapshot.get("ShipsHere") or []) + len(snapshot.get("ShipsRemote") or [])
            if self._log_callback:
                self._log_callback(
                    "EDSM",
                    f"Fleet snapshot queued: {ships} ship(s) from {snapshot.get('StarSystem') or 'latest shipyard'}",
                    "INFO",
                )
            self._arm_flush(immediate=True, expected_generation=generation)
        except Exception as exc:
            logging.warning("EDSM fleet snapshot sync failed: %s", exc)
        finally:
            with self._queue_lock:
                if self._fleet_sync_generation == generation:
                    self._fleet_sync_generation = None

    def _do_backfill(self, journal_path, generation, db_conn, db_lock):
        try:
            if not journal_path or not os.path.exists(journal_path):
                return

            all_files = sorted((
                f for f in os.listdir(journal_path)
                if f.startswith("Journal.") and f.endswith(".log")
            ), key=journal_sort_key)
            if not all_files:
                return

            # The most recently modified file is the active one — the live watcher handles it.
            current = max(all_files, key=lambda f: os.path.getmtime(os.path.join(journal_path, f)))

            if generation != self._profile_generation:
                return
            with db_lock:
                done = {r[0] for r in db_conn.execute("SELECT journal_file FROM edsm_backfill").fetchall()}

            to_process = [f for f in all_files if f != current and f not in done]
            if not to_process:
                return

            logging.info(f"EDSM backfill: {len(to_process)} journal file(s) to process")
            total = 0
            for filename in to_process:
                if generation != self._profile_generation:
                    return
                total += self._backfill_file(
                    os.path.join(journal_path, filename), filename,
                    generation, db_conn, db_lock,
                )

            if total > 0:
                if self._log_callback:
                    self._log_callback("EDSM", f"Backfilled {total} historical event(s) — uploading", "INFO")
                self._arm_flush(immediate=True, expected_generation=generation)
        except Exception as e:
            logging.warning(f"EDSM backfill error: {e}")

    def _backfill_file(self, filepath, filename, generation, db_conn, db_lock):
        """Read one journal file, insert relevant events into edsm_queue. Returns count queued."""
        count = 0
        system_name = None
        system_coords = None
        system_address = None
        batch = []

        try:
            with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        raw = json.loads(line)
                    except Exception:
                        continue

                    ev = raw.get("event", "")
                    if not ev:
                        continue

                    # Mirror queue_journal_event: jump events carry their own system context.
                    if ev in ("FSDJump", "Location", "CarrierJump"):
                        system_name = raw.get("StarSystem") or system_name
                        system_coords = raw.get("StarPos") or system_coords
                        system_address = raw.get("SystemAddress") or system_address

                    if ev in _EDSM_DISCARD_EVENTS:
                        continue

                    enriched = dict(raw)
                    if system_name:
                        enriched["_systemName"] = system_name
                    if system_address is not None:
                        enriched["_systemAddress"] = system_address
                    if system_coords:
                        enriched["_systemCoordinates"] = system_coords

                    batch.append((time.time(), json.dumps(enriched)))
                    count += 1

                    if len(batch) >= 200:
                        if generation != self._profile_generation:
                            return count
                        with db_lock:
                            db_conn.executemany(
                                "INSERT INTO edsm_queue (queued_ts, event_json) VALUES (?, ?)", batch
                            )
                            db_conn.commit()
                        batch = []

            if batch:
                if generation != self._profile_generation:
                    return count
                with db_lock:
                    db_conn.executemany(
                        "INSERT INTO edsm_queue (queued_ts, event_json) VALUES (?, ?)", batch
                    )
                    db_conn.commit()

            if generation != self._profile_generation:
                return count
            with db_lock:
                db_conn.execute(
                    "INSERT OR REPLACE INTO edsm_backfill (journal_file, backfilled_ts) VALUES (?, ?)",
                    (filename, time.time()),
                )
                db_conn.commit()

        except Exception as e:
            logging.warning(f"EDSM: failed to backfill {filename}: {e}")
            count = 0

        return count

    # ------------------------------------------------------------------

    def _do_flush(self):
        with self._queue_lock:
            self._flush_timer = None
            generation = self._profile_generation
            db_conn = self._db_conn
            db_lock = self._db_lock

        if not db_conn:
            return

        try:
            with db_lock:
                rows = db_conn.execute(
                    "SELECT id, event_json FROM edsm_queue ORDER BY id ASC LIMIT ?",
                    (_BATCH_SIZE,),
                ).fetchall()
        except Exception as e:
            logging.warning(f"EDSM: DB read failed: {e}")
            return

        if not rows:
            return

        ids = [r[0] for r in rows]
        try:
            batch = [json.loads(r[1]) for r in rows]
        except Exception as e:
            logging.warning(f"EDSM: failed to parse queued events: {e}")
            return

        cmdr = self.config.get("edsm_cmdr_name", "").strip()
        key = self.config.get("edsm_api_key", "").strip()
        game_version = self._game_version
        game_build = self._game_build

        if not cmdr or not key or not game_version or not game_build:
            self._arm_flush()
            return

        def _send():
            try:
                payload = {
                    "commanderName": cmdr,
                    "apiKey": key,
                    "fromSoftware": "VoidCompass",
                    "fromSoftwareVersion": APP_VERSION,
                    "fromGameVersion": game_version,
                    "fromGameBuild": game_build,
                    "message": batch,
                }
                with self._http_limiter:
                    headers = {"User-Agent": f"VoidCompass/{APP_VERSION}"}
                    r = self._session.post(
                        "https://www.edsm.net/api-journal-v1",
                        json=payload,
                        headers=headers,
                        timeout=20,
                    )
                    r.raise_for_status()
                    try:
                        resp = r.json()
                    except Exception:
                        resp = {}
                    msgnum = resp.get("msgnum", 100)
                    msg = resp.get("msg", "OK")
                    if generation != self._profile_generation:
                        return
                    if msgnum >= 200:
                        # Credential/cmdr error — drop the batch, don't retry.
                        logging.warning(f"EDSM rejected batch [{msgnum}]: {msg}")
                        with db_lock:
                            db_conn.execute(
                                f"DELETE FROM edsm_queue WHERE id IN ({','.join('?'*len(ids))})", ids
                            )
                            db_conn.commit()
                        if self._log_callback:
                            self._log_callback("EDSM", f"Upload rejected [{msgnum}]: {msg}", "ERROR")
                    else:
                        self._retry_count = 0
                        with db_lock:
                            db_conn.execute(
                                f"DELETE FROM edsm_queue WHERE id IN ({','.join('?'*len(ids))})", ids
                            )
                            remaining = db_conn.execute("SELECT COUNT(*) FROM edsm_queue").fetchone()[0]
                            db_conn.commit()
                        logging.debug(f"EDSM upload OK: {len(batch)} events")
                        if self._log_callback:
                            self._log_callback("EDSM", f"Uploaded {len(batch)} event(s) to EDSM", "INFO")
                        if remaining > 0:
                            self._arm_flush(immediate=True, expected_generation=generation)
            except Exception as e:
                # Network/HTTP error — rows stay in DB, retry with backoff.
                if generation != self._profile_generation:
                    return
                logging.warning(f"EDSM batch upload failed ({len(batch)} events): {e}")
                retry_delay = _RETRY_DELAYS[min(self._retry_count, len(_RETRY_DELAYS) - 1)]
                self._retry_count += 1
                if self._log_callback:
                    self._log_callback("EDSM", f"Upload failed, retrying in {retry_delay}s", "WARN")
                self._arm_flush(delay=retry_delay, expected_generation=generation)

        threading.Thread(target=_send, daemon=True).start()

    # ------------------------------------------------------------------
    # Read-only EDSM / Spansh fetch helpers (unchanged)
    # ------------------------------------------------------------------

    def _limited_get(self, url, params=None, timeout=10, retries=2):
        last_exc = None
        for attempt in range(retries + 1):
            with self._http_limiter:
                try:
                    headers = {'User-Agent': f'VoidCompass/{APP_VERSION}'}
                    r = self._session.get(url, params=params, headers=headers, timeout=timeout)
                    r.raise_for_status()
                    return r
                except Exception as e:
                    last_exc = e
            if attempt < retries:
                time.sleep(0.25 * (attempt + 1))
        raise last_exc

    @staticmethod
    def _recheck_params(params, recheck):
        """EDSM's API sits behind a CDN that keeps each reply for a day, keyed
        by the URL. A system asked about before EDSM heard of it (on arrival,
        ahead of our own upload of the jump; or as Jump Info's next system)
        stays "unknown" there all day. A recheck adds a parameter EDSM
        ignores, so it reaches EDSM itself."""
        if recheck:
            params = {**params, "recheck": int(time.time())}
        return params

    # Cloudflare's word for a reply that came from EDSM itself just now; anything else may be its copy of one up to a day old.
    _FRESH = frozenset({"MISS", "EXPIRED", "BYPASS", "DYNAMIC", "REVALIDATED"})

    def _traffic_json(self, system_name, recheck=False, retries=1):
        """EDSM's traffic reply for a system, and whether it was asked past the CDN. A reply saying EDSM has never heard of the
        system can be the CDN's copy of one from up to a day ago, from before your own upload of the jump reached EDSM (6.0.3:
        a commander back the next day to scan a system was told nobody had logged it). Unless it came from EDSM just now, it's
        asked again past the cache."""
        url = "https://www.edsm.net/api-system-v1/traffic"
        response = self._limited_get(url, params=self._recheck_params({"systemName": system_name}, recheck), timeout=10, retries=retries)
        data = response.json()
        logged = isinstance(data, dict) and bool(data.get("id") or data.get("name"))
        cached = str((getattr(response, "headers", None) or {}).get("cf-cache-status") or "").upper() not in self._FRESH
        if recheck or logged or not cached:
            return data, bool(recheck)
        return self._limited_get(url, params=self._recheck_params({"systemName": system_name}, True), timeout=10, retries=retries).json(), True

    def fetch_traffic(self, system_name, callback, recheck=False):
        def _fetch():
            result = None
            try:
                data, recheck_ = self._traffic_json(system_name, recheck)
                if isinstance(data, dict):
                    traffic = data.get("traffic") or {}
                    discovery = data.get("discovery") if isinstance(data.get("discovery"), dict) else {}
                    result = {
                        # False while EDSM has no record of the system yet.
                        "known": bool(data.get("id") or data.get("name")),
                        "day": int(traffic.get("day") or 0),
                        "week": int(traffic.get("week") or 0),
                        "total": int(traffic.get("total") or 0),
                        # Who first reported the system to EDSM, and when
                        # (as SrvSurvey shows it on its jump panel).
                        "discovered_by": str(discovery.get("commander") or "")[:64],
                        "discovered_at": str(discovery.get("date") or "")[:32],
                        "updated_at": "",
                    }
                    if result["discovered_by"] or result["total"]:
                        result["updated_at"] = self._latest_body_update(system_name, recheck_)
            except Exception as e:
                logging.warning(f"Traffic fetch failed: {e}")
            callback(result)
        threading.Thread(target=_fetch, daemon=True).start()

    def _latest_body_update(self, system_name, recheck=False):
        """When EDSM last had new data for the system: its bodies' newest
        update time, as SrvSurvey reads it. Empty when unknown."""
        try:
            response = self._limited_get("https://www.edsm.net/api-system-v1/bodies",
                                         params=self._recheck_params({"systemName": system_name}, recheck),
                                         timeout=12, retries=0)
            bodies = (response.json() or {}).get("bodies") or []
            times = [str(body.get("updateTime") or "") for body in bodies if isinstance(body, dict)]
            return max((value for value in times if value), default="")[:32]
        except Exception as exc:
            logging.debug("EDSM body update time unavailable for %s: %s", system_name, exc)
            return ""

    # EDSM station types (as SrvSurvey groups them for its jump panel).
    _JUMP_STARPORTS = {
        "coriolis starport", "orbis starport", "ocellus starport",
        "asteroid base", "planetary port", "mega ship",
    }

    def fetch_jump_intel(self, system_name, callback):
        """What EDSM knows of the system a jump is heading for (Jump Info).

        ``callback`` gets a dict: ``available`` False when EDSM could not be
        asked, ``known`` False when EDSM has never logged the system.
        """
        def _fetch():
            callback(self._jump_intel(system_name))
        threading.Thread(target=_fetch, daemon=True).start()

    def _jump_intel(self, system_name):
        name = str(system_name or "").strip()
        intel = {
            "system": name, "available": True, "known": False,
            "discovered_by": "", "discovered_at": "", "updated_at": "",
            "traffic": {"day": 0, "week": 0, "total": 0},
            "ports": {"starports": 0, "outposts": 0, "settlements": 0, "carriers": 0},
        }
        try:
            data, fresh = self._traffic_json(name)
        except Exception as exc:
            logging.info("EDSM jump intel unavailable for %s: %s", name, exc)
            return {**intel, "available": False}
        # What was asked past the cache, the rest is too: its other replies would be as old.
        params = self._recheck_params({"systemName": name}, fresh)
        # EDSM answers an unlogged system with an empty list or object.
        if not isinstance(data, dict) or not (data.get("id") or data.get("name")):
            return intel
        intel["known"] = True
        traffic = data.get("traffic") if isinstance(data.get("traffic"), dict) else {}
        intel["traffic"] = {key: max(0, int(traffic.get(key) or 0)) for key in ("day", "week", "total")}
        discovery = data.get("discovery") if isinstance(data.get("discovery"), dict) else {}
        intel["discovered_by"] = str(discovery.get("commander") or "")[:64]
        intel["discovered_at"] = str(discovery.get("date") or "")[:32]
        try:
            bodies_reply = self._limited_get("https://www.edsm.net/api-system-v1/bodies",
                                             params=params, timeout=12, retries=0).json() or {}
            bodies = [body for body in bodies_reply.get("bodies") or () if isinstance(body, dict)]
            # Read for when EDSM last updated the system (and an older
            # system's discoverer), not for counting its bodies.
            times = [str(body.get("updateTime") or "") for body in bodies]
            intel["updated_at"] = max((value for value in times if value), default="")[:32]
            if not intel["discovered_by"]:
                # Older systems: the earliest body discovery stands in.
                found = sorted(
                    (str(body["discovery"].get("date") or ""), str(body["discovery"].get("commander") or ""))
                    for body in bodies if isinstance(body.get("discovery"), dict)
                    and body["discovery"].get("commander"))
                if found:
                    intel["discovered_at"], intel["discovered_by"] = found[0][0][:32], found[0][1][:64]
        except Exception as exc:
            logging.debug("EDSM bodies unavailable for %s: %s", name, exc)
        try:
            stations_reply = self._limited_get("https://www.edsm.net/api-system-v1/stations",
                                               params=params, timeout=12, retries=0).json() or {}
            ports = intel["ports"]
            intel["stations"] = self._jump_stations(stations_reply.get("stations"))
            for station in stations_reply.get("stations") or ():
                kind = str((station or {}).get("type") or "").casefold()
                if "carrier" in kind:
                    ports["carriers"] += 1
                elif "settlement" in kind:
                    ports["settlements"] += 1
                elif "outpost" in kind:
                    ports["outposts"] += 1
                elif kind in self._JUMP_STARPORTS or "starport" in kind:
                    ports["starports"] += 1
        except Exception as exc:
            logging.debug("EDSM stations unavailable for %s: %s", name, exc)
        try:
            # 5.8.9 (Law & Disorder): how it's policed and who runs it. An unpopulated system has no information.
            reply = self._limited_get("https://www.edsm.net/api-v1/system", params={**params, "showInformation": 1},
                                      timeout=12, retries=0).json()
            information = reply.get("information") if isinstance(reply, dict) else None
            if isinstance(information, dict) and information:
                intel["law"] = {key: str(information.get(key) or "")[:80]
                                for key in ("security", "government", "allegiance", "faction")}
        except Exception as exc:
            logging.debug("EDSM system information unavailable for %s: %s", name, exc)
        return intel

    @staticmethod
    def _jump_stations(rows):
        """A system's stations, nearest first, cut to what the Dashboard lists."""
        stations = []
        for row in rows or ():
            if not isinstance(row, dict) or not row.get("name"):
                continue
            try:
                distance = round(float(row.get("distanceToArrival")), 1)
            except (TypeError, ValueError):
                distance = None
            services = [label for key, label in (("haveMarket", "market"), ("haveShipyard", "shipyard"),
                                                  ("haveOutfitting", "outfitting")) if row.get(key)]
            faction = row.get("controllingFaction") if isinstance(row.get("controllingFaction"), dict) else {}
            stations.append({"name": str(row["name"])[:80], "type": str(row.get("type") or "")[:40],
                             "distance_ls": distance, "services": services,
                             "faction": str(faction.get("name") or "")[:80]})
        stations.sort(key=lambda row: (row["distance_ls"] is None, row["distance_ls"] or 0))
        return stations[:60]

    def fetch_system_bodies(self, system_name, callback):
        """Fetch public body architecture for a known system."""
        def _fetch():
            result = None
            try:
                params = {"systemName": system_name}
                url = "https://www.edsm.net/api-system-v1/bodies"
                response = self._limited_get(url, params=params, timeout=12, retries=1)
                data = response.json()
                if isinstance(data, dict) and isinstance(data.get("bodies"), list):
                    result = data
            except Exception as exc:
                logging.warning("EDSM body architecture fetch failed for %s: %s", system_name, exc)
            callback(result)
        threading.Thread(target=_fetch, daemon=True).start()

    def fetch_system_coords(self, system_name, callback):
        def _fetch():
            try:
                params = {'systemName': system_name, 'showCoordinates': 1}
                url = "https://www.edsm.net/api-v1/system"
                r = self._limited_get(url, params=params, timeout=12, retries=2)
                data = r.json()
                if isinstance(data, dict) and "coords" in data:
                    callback(data.get("name", system_name), data["coords"])
                else:
                    callback(system_name, None)
            except Exception as e:
                logging.warning(f"Coords fetch failed: {e}")
                callback(system_name, None)
        threading.Thread(target=_fetch, daemon=True).start()

    def fetch_system_details(self, system_name, callback):
        def _fetch():
            try:
                params = {'systemName': system_name, 'showInformation': 1, 'showPrimaryStar': 1}
                url = "https://www.edsm.net/api-v1/system"
                r = self._limited_get(url, params=params, timeout=12, retries=2)
                data = r.json()
                if isinstance(data, dict) and "name" in data:
                    callback(data)
                else:
                    callback(None)
            except Exception as e:
                logging.warning(f"System details fetch failed: {e}")
                callback(None)
        threading.Thread(target=_fetch, daemon=True).start()

    def fetch_spansh_system(self, system_address, callback):
        def _fetch():
            try:
                url = f"https://spansh.co.uk/api/dump/{system_address}/"
                r = self._limited_get(url, timeout=15, retries=1)
                data = r.json()
                callback(data if isinstance(data, dict) else None)
            except Exception as e:
                logging.warning(f"Spansh system dump failed: {e}")
                callback(None)
        threading.Thread(target=_fetch, daemon=True).start()

    def fetch_system_blurb(self, system_name, callback):
        def _fetch():
            try:
                params = {"systemName": system_name}
                url = "https://www.edsm.net/en/system"
                r = self._limited_get(url, params=params, timeout=15, retries=2)
                text = r.text

                match = re.search(
                    r"Galactic Mapping Project entry.*?<div class=\"card-body\">(.*?)</div>",
                    text,
                    re.S | re.I
                )
                if not match:
                    callback(None)
                    return

                block = match.group(1)
                paragraphs = re.findall(r"<p[^>]*>(.*?)</p>", block, re.S | re.I)
                cleaned = []
                for p in paragraphs:
                    p = re.sub(r"<[^>]+>", "", p)
                    p = html.unescape(p).strip()
                    if p:
                        cleaned.append(p)
                if not cleaned:
                    callback(None)
                    return

                blurb = " ".join(cleaned[:2]).strip()
                if len(blurb) > 420:
                    blurb = blurb[:417].rstrip() + "..."
                callback(blurb or None)
            except Exception as e:
                logging.warning(f"System blurb fetch failed: {e}")
                callback(None)

        threading.Thread(target=_fetch, daemon=True).start()
