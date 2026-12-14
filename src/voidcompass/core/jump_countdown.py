"""The game's own jump countdown (5.9.1).

StartJump is written as the drive finishes charging, and that's when the game starts counting: four numbers a second
apart, then the drive engages, and the ship leaves COUNTDOWN_S after StartJump (the hyperspace tunnel opens, or the ship
drops into supercruise). Status.json's FsdJump bit rises with StartJump, within a second, so it marks the start of the
countdown, not the jump.

From the commander's journals: in 7,376 hyperspace jumps the music turned to NoTrack (the tunnel opening) 5 s after
StartJump (6 s in one jump in eight: the timestamps are whole seconds), and 1,082 of 1,114 supercruise entries came 5 s
after it. Until 5.9.1 the Navigation HUD took the FsdJump bit for the tunnel, so its count ended as the game's began.
"""

COUNTDOWN_S = 5.0
# The last second of it: the numbers are done and the drive engages.
ENGAGE_S = 1.0
