import { registerRoot } from "remotion";
import { makeRoot } from "./Root";
import { SHORTS } from "./shorts";

registerRoot(makeRoot(SHORTS));
