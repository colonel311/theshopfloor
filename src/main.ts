import { mountDebug } from "./ui/debug";
import { mountGame } from "./ui/game";
import "./style.css";

const root = document.querySelector("#app");
if (!(root instanceof HTMLElement)) {
  throw new Error("Missing #app");
}

const debug = new URLSearchParams(window.location.search).has("debug");
if (debug) {
  mountDebug(root);
} else {
  mountGame(root);
}