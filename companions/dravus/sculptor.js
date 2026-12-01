// A worker: sculpts Dravus's parts (bust.js) away from the page, so his face keeps drawing while it works.
import {buffersOf, sculptAll} from "./bust.js";

self.onmessage = () => {
  const meshes = sculptAll();
  self.postMessage(meshes, buffersOf(meshes));
};
