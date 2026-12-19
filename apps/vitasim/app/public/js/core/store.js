(function(global){
  'use strict';
  const State=global.VitaSimState=global.VitaSimState||{};
  State.createStore=function(initialValue){
    let value=initialValue;
    const listeners=new Set();
    return {
      get:function(){return value},
      set:function(next){value=typeof next==='function'?next(value):next;listeners.forEach(function(fn){try{fn(value)}catch(err){console.error(err)}});return value},
      patch:function(partial){return this.set(Object.assign({},value,partial))},
      subscribe:function(fn){listeners.add(fn);return function(){listeners.delete(fn)}},
      clear:function(){listeners.clear()}
    };
  };
  State.session={
    get:function(key,fallback){const value=sessionStorage.getItem(key);return value===null?fallback:value},
    set:function(key,value){if(value===undefined||value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,String(value))},
    remove:function(key){sessionStorage.removeItem(key)}
  };
})(window);
