// Collapse the old medical subcategories without discarding any cases.
export const CATEGORIES=Object.freeze(["Internistisch","Trauma"]);
export function caseCategory(p){
 const explicit=typeof p?.category==="string"?p.category.trim():"";
 if(explicit)return explicit.toLowerCase()==="trauma"?"Trauma":"Internistisch";
 return /fraktur|trauma|sturz|schnitt|vu |verätzung|wunde/i.test([p?.name,p?.description,p?.instructorText].join(" "))?"Trauma":"Internistisch";
}
