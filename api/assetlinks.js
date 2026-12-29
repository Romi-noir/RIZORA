"use strict";
function fingerprints(value){
  return String(value||"").split(/[;,\s]+/).map(function(item){
    return item.trim().replace(/[^a-f0-9]/gi,"").toUpperCase();
  }).filter(function(item){return /^[A-F0-9]{64}$/.test(item);}).map(function(item){return item.match(/.{2}/g).join(":");});
}
module.exports=function assetLinksHandler(req,res){
  if(req.method!=="GET"){res.setHeader("Allow","GET");res.statusCode=405;return res.end();}
  var candidates=[
    {package_name:"com.rizora.app",fingerprints:fingerprints(process.env.RIZORA_ANDROID_APP_LINKS_RIZORA_SHA256)},
    {package_name:"com.rizora.noir",fingerprints:fingerprints(process.env.RIZORA_ANDROID_APP_LINKS_NOIR_SHA256)}
  ];
  var statements=candidates.filter(function(item){return item.fingerprints.length>0;}).map(function(item){
    return {relation:["delegate_permission/common.handle_all_urls"],target:{namespace:"android_app",package_name:item.package_name,sha256_cert_fingerprints:item.fingerprints}};
  });
  res.statusCode=200;
  res.setHeader("Cache-Control","public, max-age=300");
  res.setHeader("Content-Type","application/json; charset=utf-8");
  return res.end(JSON.stringify(statements));
};
