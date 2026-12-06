'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const frontend=read('rizora-v2.js');
const server=read('server.js');
const integrations=read('rizora-integrations.js');
const envExample=read('.env.example');
for(const [name,source] of [['frontend',frontend],['server',server],['integrations',integrations],['environment template',envExample]]){
  assert.doesNotMatch(source,/turnstile|challenges\.cloudflare\.com|captcha_token/i,name+' must not depend on Cloudflare Turnstile');
}
assert.match(server,/checkAuthRateLimit\(\s*db,\s*req,\s*"login"/,'password login rate limiting must remain enabled');
assert.match(server,/checkRateLimit\(\s*loginAttempts/,'identifier/IP login throttling must remain enabled');
assert.match(server,/checkAuthRateLimit\(\s*db,\s*req,\s*"otp_send"/,'OTP send rate limiting must remain enabled');
assert.match(server,/checkAuthRateLimit\(\s*db,\s*req,\s*"otp_verify"/,'OTP verify rate limiting must remain enabled');
assert.match(server,/googleOAuthClient\.verifyIdToken/,'Google identity verification must remain enabled');
assert.match(server,/verifyAuthOtp\(/,'OTP code verification must remain enabled');
assert.match(frontend,/twoFactorCode/,'RIZORA account two-factor verification must remain available');
assert.match(frontend,/Authenticator code/,'RIZORA account authenticator prompt must remain available');
console.log('RIZORA auth without Cloudflare Turnstile: PASS');
