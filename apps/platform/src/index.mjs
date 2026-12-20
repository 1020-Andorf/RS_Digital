import {createRouter} from "./router.mjs";
import {accessIdentity} from "../../pruefung/src/access.js";
import exam from "../../pruefung/src/index.js";
import knowledge from "../../wissen/worker/worker.js";
import simulation,{TrainingRoom} from "../../vitasim/cloud/src/index.mjs";
export {TrainingRoom};
const platform=createRouter({identity:accessIdentity,exam,knowledge});
// Before the explicit namespace transfer, use the existing service binding.
// After transfer, all HTTP, WebSocket and DO calls run inside this single Worker.
function environment(env){
 return env.ROOMS?{...env,VITASIM:{fetch:r=>simulation.fetch(r,env)}}:env;
}
export default {fetch:(req,env,ctx)=>platform.fetch(req,environment(env),ctx),scheduled:(event,env,ctx)=>platform.scheduled(event,environment(env),ctx)};
