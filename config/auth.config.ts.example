import type {AuthConfig} from "convex/server";
const id=process.env.WORKOS_CLIENT_ID;
export default {providers:id?[
 {type:"customJwt",issuer:"https://api.workos.com/",algorithm:"RS256",jwks:`https://api.workos.com/sso/jwks/${id}`,applicationID:id},
 {type:"customJwt",issuer:`https://api.workos.com/user_management/${id}`,algorithm:"RS256",jwks:`https://api.workos.com/sso/jwks/${id}`},
]:[]} satisfies AuthConfig;
