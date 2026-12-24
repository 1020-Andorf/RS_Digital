// Difficulty is curated by the instructor, not inferred from diagnosis.
export const DIFFICULTIES=Object.freeze({easy:"Einfach",medium:"Mittel",hard:"Schwer",unrated:"Nicht eingestuft"});
export const caseDifficulty=p=>typeof p?.difficulty==="string"&&Object.hasOwn(DIFFICULTIES,p.difficulty)?p.difficulty:"unrated";
