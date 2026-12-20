import {createRouter} from "./router.mjs";
import {accessIdentity} from "../../pruefung/src/access.js";
import exam from "../../pruefung/src/index.js";
import knowledge from "../../wissen/worker/worker.js";
export default createRouter({identity:accessIdentity,exam,knowledge});
