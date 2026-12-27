// Only loaded by the isolated game test process.
import {EVENT} from "../../worker/src/game.js";
EVENT.starts = Date.now() - 60_000;
EVENT.ends = Date.now() + 86_400_000;
