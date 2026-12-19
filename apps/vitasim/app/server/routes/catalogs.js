"use strict";
const {json,collectJson}=require("../http");

function createCatalogRoutes({ADMIN_PIN,getAssessmentCatalog,setAssessmentCatalog,normalizeAssessmentCatalog,saveAssessmentCatalog,getMeasureCatalog,setMeasureCatalog,normalizeMeasureCatalog,saveMeasureCatalog}){
  return function handleCatalogRoutes(req,res){
    if(req.url==="/api/assessment-catalog"&&req.method==="GET"){json(res,200,getAssessmentCatalog());return true;}
    if(req.url==="/api/assessment-catalog"&&req.method==="POST"){
      collectJson(req,180000,(err,data)=>{try{if(err)throw err;if(String(data.pin||"")!==ADMIN_PIN)return json(res,403,{ok:false,error:"PIN falsch oder fehlt."});const catalog=normalizeAssessmentCatalog(data.catalog||{});saveAssessmentCatalog(catalog);setAssessmentCatalog(catalog);json(res,200,{ok:true,catalog});}catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Bewertung konnte nicht gespeichert werden."});}});return true;
    }
    if(req.url==="/api/measure-catalog"&&req.method==="GET"){json(res,200,getMeasureCatalog());return true;}
    if(req.url==="/api/measure-catalog"&&req.method==="POST"){
      collectJson(req,120000,(err,data)=>{try{if(err)throw err;if(String(data.pin||"")!==ADMIN_PIN)return json(res,403,{ok:false,error:"PIN falsch oder fehlt."});const catalog=normalizeMeasureCatalog(data.catalog||{});saveMeasureCatalog(catalog);setMeasureCatalog(catalog);json(res,200,{ok:true,catalog});}catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Maßnahmen konnten nicht gespeichert werden."});}});return true;
    }
    return false;
  };
}
module.exports={createCatalogRoutes};
