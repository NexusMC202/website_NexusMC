import {serviceFetch,ServiceTransportError} from './serviceTransport';
import {verificationEmailCopy} from "../app/i18n/mail";
export {localeFromCookie,verificationEmailCopy} from "../app/i18n/mail";
export type MailConfiguration = { NEXUS_ENVIRONMENT?: string; EMAIL_DELIVERY?: string; RESEND_API_KEY?: string; EMAIL_FROM?: string };
export type VerificationMessage = { email: string; code: string; locale?:'ru'|'en'; purpose?:'register'|'reset' };
export class MailDeliveryError extends Error {
  constructor(public category:'provider_http'|'transport_unknown'|'preparation_failed',public httpStatus:number|null=null){super('EMAIL_DELIVERY_FAILED');}
}
export function resolveMailConfiguration(bindings:MailConfiguration,overrides:MailConfiguration):MailConfiguration{
 for(const key of ['EMAIL_DELIVERY','NEXUS_ENVIRONMENT'] as const){if(bindings[key]!==undefined&&overrides[key]!==undefined&&bindings[key]!==overrides[key])throw Error('EMAIL_CONFIGURATION_CONFLICT');}
 return {EMAIL_DELIVERY:overrides.EMAIL_DELIVERY??bindings.EMAIL_DELIVERY,NEXUS_ENVIRONMENT:overrides.NEXUS_ENVIRONMENT??bindings.NEXUS_ENVIRONMENT,EMAIL_FROM:overrides.EMAIL_FROM??bindings.EMAIL_FROM,RESEND_API_KEY:overrides.RESEND_API_KEY??bindings.RESEND_API_KEY};
}
/** Mock requires injection by an isolated test harness; never a public code-disclosure endpoint. */
export function verificationMailer(config: MailConfiguration, mockSink?: (message: VerificationMessage) => Promise<void>) {
  const mode = config.EMAIL_DELIVERY ?? "resend";
  if (mode === "mock") {
    if (!["local", "staging"].includes(config.NEXUS_ENVIRONMENT ?? "") || !mockSink) throw new Error("Mock email requires an isolated test harness");
    return mockSink;
  }
  if (mode !== "resend" || !config.RESEND_API_KEY || !config.EMAIL_FROM) throw new Error("Email delivery is not configured");
  return async ({ email, code,locale='ru',purpose='register' }: VerificationMessage) => {
    const started=Date.now();let stage:'prepare'|'transport'='prepare';
    try {
    const copy=verificationEmailCopy(code,locale,purpose);
    stage='transport';
    const response = await serviceFetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({from:config.EMAIL_FROM,to:[email],...copy}),
          }, ['https://api.resend.com']);
    if (!response.ok) throw new MailDeliveryError('provider_http',response.status);
    console.info(JSON.stringify({event:'verification_email_request',outcome:'provider_accepted',http_status:response.status,duration_ms:Math.max(0,Date.now()-started)}));
    }catch(error){
      const failure=error instanceof MailDeliveryError?error:new MailDeliveryError(stage==='prepare'?'preparation_failed':'transport_unknown');
      // Never log provider text, request/response bodies, recipient, code or key.
      console.error(JSON.stringify({event:'verification_email_request',outcome:failure.category,http_status:failure.httpStatus,duration_ms:Math.max(0,Date.now()-started),transport_stage:error instanceof ServiceTransportError?error.stage:null,transport_kind:error instanceof ServiceTransportError?error.kind:null}));
      throw failure;
    }
  };
}
