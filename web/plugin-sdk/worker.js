// A plugin's main.js, in its Worker (5.8.7): the host hands over the token, then the SDK
// and the plugin's own script load, in that order.
self.onmessage = function boot(event) {
  self.onmessage = null;
  self.__vcBoot = {token: String((event.data && event.data.token) || "")};
  importScripts("/__void/vc.js");
  try {
    importScripts("/" + String(event.data.main || "main.js").replace(/^\/+/, ""));
  } catch (error) {
    self.vc.error("main.js didn't load:", error);
  }
};
