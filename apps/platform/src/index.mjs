import {createRouter} from "./router.mjs";
import {accessIdentity} from "../../pruefung/src/access.js";
import exam from "../../pruefung/src/index.js";
import knowledge from "../../wissen/worker/worker.js";
import simulation,{TrainingRoom} from "../../vitasim/cloud/src/index.mjs";
export {TrainingRoom};
const platform=createRouter({identity:accessIdentity,exam,knowledge});
// Internal adapter: no external VitaSim Worker or service binding.
function environment(env){
 return {...env,VITASIM:env.ROOMS?{fetch:r=>simulation.fetch(r,env)}:undefined};
}
export default {fetch:(req,env,ctx)=>platform.fetch(req,environment(env),ctx),scheduled:(event,env,ctx)=>platform.scheduled(event,environment(env),ctx)};
