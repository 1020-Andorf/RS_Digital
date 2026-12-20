import normal from "../../data/presets/normal.json" with {type:"json"};
import asthma from "../../data/presets/asthma.json" with {type:"json"};
import anaphylaxie from "../../data/presets/anaphylaxie.json" with {type:"json"};
import hypovolaemie from "../../data/presets/hypovolaemie.json" with {type:"json"};
import sepsis from "../../data/presets/sepsis.json" with {type:"json"};
import stemi from "../../data/presets/stemi.json" with {type:"json"};
import cpr from "../../data/presets/cpr-rosc-test.json" with {type:"json"};
export const CASES={normal,asthma,anaphylaxie,hypovolaemie,sepsis,stemi,"cpr-rosc-test":cpr};
export const summaries=()=>Object.entries(CASES).map(([id,c])=>({id,name:c.name||id,description:c.description||""}));
