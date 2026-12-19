(function(global){
  'use strict';
  const Api=global.VitaSimApi=global.VitaSimApi||{};
  async function parseResponse(response){
    const type=response.headers.get('content-type')||'';
    const body=type.includes('application/json')?await response.json():await response.text();
    if(!response.ok){
      const message=body&&typeof body==='object'?(body.error||body.message):body;
      const err=new Error(message||('HTTP '+response.status));
      err.status=response.status;
      err.body=body;
      throw err;
    }
    return body;
  }
  Api.get=async function(url,options){
    const opts=options||{};
    const response=await fetch(url,{...opts,method:'GET',cache:opts.cache||'no-store'});
    return parseResponse(response);
  };
  Api.post=async function(url,data,options){
    const opts=options||{};
    const response=await fetch(url,{...opts,method:'POST',headers:{'Content-Type':'application/json',...(opts.headers||{})},body:JSON.stringify(data??{})});
    return parseResponse(response);
  };
  Api.del=async function(url,data,options){
    const opts=options||{};
    const response=await fetch(url,{...opts,method:'DELETE',headers:{'Content-Type':'application/json',...(opts.headers||{})},body:data===undefined?undefined:JSON.stringify(data)});
    return parseResponse(response);
  };
})(window);
