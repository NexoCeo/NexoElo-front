import { describe, expect, it } from "vitest";
import { parseWhatsAppSignupEvent, signupExtras } from "./whatsapp-signup";

const origin = "https://www.facebook.com";
describe("Embedded Signup coexistência", () => {
  it("usa v5 sem desabilitar coexistência", () => expect(signupExtras).toEqual({ version: "v5" }));
  it("aceita número do aplicativo e contas v5", () => {
    expect(parseWhatsAppSignupEvent(origin, JSON.stringify({
      type:"WA_EMBEDDED_SIGNUP", event:"FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
      data:{phone_number_id:"123",messaging_account_ids:["456","789"],is_on_biz_app:true},
    }))).toEqual({kind:"finish",assets:{phoneNumberId:"123",messagingAccountIds:["456","789"],coexistencia:true}});
  });
  it("aceita número novo v5", () => expect(parseWhatsAppSignupEvent(origin,{
    type:"WA_EMBEDDED_SIGNUP",event:"FINISH",data:{phone_number_id:"123",messaging_account_ids:["456"],is_on_biz_app:false}
  })).toEqual({kind:"finish",assets:{phoneNumberId:"123",messagingAccountIds:["456"],coexistencia:false}}));
  it("aceita retorno legado da Meta", () => expect(parseWhatsAppSignupEvent(origin,{
    type:"WA_EMBEDDED_SIGNUP",event:"FINISH",data:{phone_number_id:"123",waba_id:"456"}
  })).toEqual({kind:"finish",assets:{phoneNumberId:"123",messagingAccountIds:["456"],coexistencia:false}}));
  it("rejeita origem não confiável", () => expect(parseWhatsAppSignupEvent("https://facebook.com.evil.test",{type:"WA_EMBEDDED_SIGNUP",event:"FINISH"})).toBeNull());
  it("rejeita identificadores ausentes", () => expect(parseWhatsAppSignupEvent(origin,{type:"WA_EMBEDDED_SIGNUP",event:"FINISH",data:{waba_id:"456"}})).toEqual({kind:"missing"}));
  it("trata cancelamento", () => expect(parseWhatsAppSignupEvent(origin,{type:"WA_EMBEDDED_SIGNUP",event:"CANCEL"})).toEqual({kind:"cancel"}));
});
