import { z } from "zod";

const secret = z.string().min(32);
const optional = z.string().optional();
const https = z.string().url().startsWith("https://");
const optionalHttps = z.union([https, z.literal("")]).optional();
const config = z.object({
  NODE_ENV: z.enum(["test", "development", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url(),
  DATABASE_URL: z.string().url().startsWith("mysql://"),
  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  MAIL_HOST: z.string().min(1),
  MAIL_PORT: z.coerce.number().int().min(1).max(65535),
  MAIL_USERNAME: optional, MAIL_PASSWORD: optional,
  MAIL_ENCRYPTION: z.enum(["ssl","tls","none"]),
  MAIL_FROM_ADDRESS: z.string().email(),
  MAIL_FROM_NAME: z.string().min(1),
  REQUIRE_EMAIL_VERIFICATION: z.enum(["true","false"]).transform(x=>x==="true"),
  OTP_EXPIRE_SECONDS: z.coerce.number().int().positive().max(900),
  OTP_RESEND_SECONDS: z.coerce.number().int().positive(),
  ESEWA_PRODUCT_CODE: optional, ESEWA_SECRET_KEY: optional,
  ESEWA_PAYMENT_URL: optionalHttps, ESEWA_STATUS_URL: optionalHttps,
  KHALTI_SECRET_KEY: optional, KHALTI_BASE_URL: optionalHttps.default("https://dev.khalti.com/api/v2"),
  CONNECTIPS_MERCHANT_ID: optional, CONNECTIPS_APP_ID: optional, CONNECTIPS_APP_NAME: optional,
  CONNECTIPS_PRIVATE_KEY: optional, CONNECTIPS_PASSWORD: optional,
  CONNECTIPS_PAYMENT_URL: optionalHttps.default("https://uat.connectips.com/connectipswebgw/loginpage"),
  CONNECTIPS_VERIFY_URL: optionalHttps.default("https://uat.connectips.com/connectipswebws/api/creditor/validatetxn"),
  SEED_ADMIN_PASSWORD: optional
}).superRefine((v,ctx)=>{
  const check=(condition,key,message)=>{if(!condition)ctx.addIssue({code:"custom",path:[key],message});};
  check(v.JWT_ACCESS_SECRET!==v.JWT_REFRESH_SECRET,"JWT_REFRESH_SECRET","Must differ from access secret");
  check(Boolean(v.MAIL_USERNAME)===Boolean(v.MAIL_PASSWORD),"MAIL_PASSWORD","Set both SMTP credentials or neither");
  check(v.MAIL_PORT!==465 || v.MAIL_ENCRYPTION==="ssl","MAIL_ENCRYPTION","Port 465 requires implicit TLS");
  if (URL.canParse(v.NEXT_PUBLIC_APP_URL)) {
    const url = new URL(v.NEXT_PUBLIC_APP_URL);
    check(["http:","https:"].includes(url.protocol) && !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash, "NEXT_PUBLIC_APP_URL","Use an HTTP(S) origin without a path or credentials");
    check(v.NODE_ENV !== "production" || url.protocol === "https:" || ["localhost","127.0.0.1","[::1]"].includes(url.hostname),
      "NEXT_PUBLIC_APP_URL","Use HTTPS for non-loopback production deployments");
  }
});

/** Validate once without including secret values in error output. @param {object} source @returns {object} */
export function readEnv(source) {
  const result=config.safeParse(source);
  if(!result.success) throw new Error("GLITCH configuration: "+result.error.issues.map(i=>`${i.path.join(".")}: ${i.message}`).join("; "));
  return Object.freeze(result.data);
}
export const env=readEnv(process.env);
