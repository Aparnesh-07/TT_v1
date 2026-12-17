import { Resend } from "resend";
import { getOptionalEnv, getRequiredEnv } from "@/lib/env";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailOutput {
  messageId: string;
}

export async function sendEmailWithResend(
  input: SendEmailInput
): Promise<SendEmailOutput> {
  const apiKey = getRequiredEnv("RESEND_API_KEY");
  const from = getOptionalEnv(
    "RESEND_FROM_EMAIL",
    "Timetable Assistant <onboarding@resend.dev>"
  );

  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  if (error || !data?.id) {
    throw new Error(error?.message ?? "Resend did not return a message ID.");
  }

  return { messageId: data.id };
}
