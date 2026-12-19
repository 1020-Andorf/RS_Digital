"use strict";
function createStaticRoutes({serve}){
  return function handleStaticRoutes(req,res){
    if(req.url==="/"){serve(res,"index.html");return true;}
    if(req.url==="/notes"||req.url==="/notes.html"){serve(res,"notes.html");return true;}
    if(req.url==="/connect"||req.url==="/connect.html"){serve(res,"connect.html");return true;}
    if(req.url==="/display"){serve(res,"display.html");return true;}
    if(req.url==="/devices"||req.url==="/devices.html"){serve(res,"devices.html");return true;}
    if(req.url==="/control"||req.url.startsWith("/control?")){serve(res,"control.html");return true;}
    if(req.url==="/verwaltung"){serve(res,"control.html");return true;}
    if(req.url==="/debriefing"||req.url.startsWith("/debriefing?")){serve(res,"debriefing.html");return true;}
    if(req.url==="/library"||req.url==="/library.html"){serve(res,"library.html");return true;}
    if(req.url==="/algorithms"){serve(res,"algorithms.html");return true;}
    return false;
  };
}
module.exports={createStaticRoutes};
