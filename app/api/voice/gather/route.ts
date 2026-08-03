import { twiml as Twiml } from "twilio";
import { getDbPool } from "@/lib/db";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { clearSessionAnswers, getOrCreateSession, updateSession, type CallSession } from "@/lib/twilio/session";
import { geocodeAddress } from "@/lib/twilio/geocode";
import { isAffirmative, isNegative, parsePassengerCount } from "@/lib/twilio/speech";
import { createPhoneBooking } from "@/lib/twilio/booking";

export const runtime = "nodejs";

const MAX_RETRIES = 2;
const SAY_OPTS = { language: "en-AU" as const };

function say(vr: InstanceType<typeof Twiml.VoiceResponse>, text: string) {
  vr.say(SAY_OPTS, text);
}

function gatherSpeech(vr: InstanceType<typeof Twiml.VoiceResponse>, step: string, prompt: string) {
  const gather = vr.gather({
    input: ["speech"],
    action: `/api/voice/gather?step=${step}`,
    method: "POST",
    speechTimeout: "auto",
    language: "en-AU",
  });
  gather.say(SAY_OPTS, prompt);
  say(vr, "Sorry, we didn't catch that. Please call back to book your taxi. Goodbye.");
  vr.hangup();
}

function gatherChoice(vr: InstanceType<typeof Twiml.VoiceResponse>, step: string, prompt: string) {
  const gather = vr.gather({
    input: ["dtmf", "speech"],
    numDigits: 1,
    action: `/api/voice/gather?step=${step}`,
    method: "POST",
    speechTimeout: "auto",
    language: "en-AU",
  });
  gather.say(SAY_OPTS, prompt);
  say(vr, "Sorry, we didn't catch that. Please call back to book your taxi. Goodbye.");
  vr.hangup();
}

function giveUp(vr: InstanceType<typeof Twiml.VoiceResponse>) {
  say(vr, "I'm having trouble understanding. Please call back and try again. Goodbye.");
  vr.hangup();
}

export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const step = new URL(request.url).searchParams.get("step") ?? "pickup";
  const callSid = params.CallSid;
  const speech = params.SpeechResult || null;
  const digits = params.Digits || null;

  const pool = getDbPool();
  let session: CallSession = await getOrCreateSession(pool, callSid, params.From ?? null);

  const vr = new Twiml.VoiceResponse();

  async function retryOrGiveUp(retryStep: string, retryPrompt: string) {
    if (session.retryCount >= MAX_RETRIES) {
      giveUp(vr);
      return;
    }
    await updateSession(pool, callSid, { retryCount: session.retryCount + 1 });
    gatherSpeech(vr, retryStep, retryPrompt);
  }

  switch (step) {
    case "pickup": {
      if (!speech) {
        await retryOrGiveUp("pickup", "Sorry, I didn't catch that. Where would you like to be picked up from?");
        break;
      }
      const geo = await geocodeAddress(speech);
      if (!geo) {
        await retryOrGiveUp("pickup", "Sorry, I couldn't find that address. Can you say the pickup address again?");
        break;
      }
      await updateSession(pool, callSid, {
        pickupText: speech,
        pickupLat: geo.lat,
        pickupLng: geo.lng,
        pickupSuburb: geo.suburb,
        retryCount: 0,
      });
      gatherSpeech(vr, "destination", "Got it. Where are you heading to?");
      break;
    }

    case "destination": {
      if (!speech) {
        await retryOrGiveUp("destination", "Sorry, I didn't catch that. Where are you heading to?");
        break;
      }
      const geo = await geocodeAddress(speech);
      if (!geo) {
        await retryOrGiveUp("destination", "Sorry, I couldn't find that address. Can you say your destination again?");
        break;
      }
      await updateSession(pool, callSid, {
        destinationText: speech,
        destinationLat: geo.lat,
        destinationLng: geo.lng,
        destinationSuburb: geo.suburb,
        retryCount: 0,
      });
      gatherSpeech(vr, "name", "Thanks. Can I get your name for the booking?");
      break;
    }

    case "name": {
      if (!speech) {
        await retryOrGiveUp("name", "Sorry, I didn't catch that. What name should I book this under?");
        break;
      }
      await updateSession(pool, callSid, { customerName: speech, retryCount: 0 });
      gatherChoice(vr, "passengers", "And how many passengers will be travelling? You can say a number or press it on your keypad.");
      break;
    }

    case "passengers": {
      const count = parsePassengerCount(speech, digits);
      if (count === null) {
        await retryOrGiveUp("passengers", "Sorry, how many passengers — between 1 and 8?");
        break;
      }
      await updateSession(pool, callSid, { passengerCount: count, retryCount: 0 });
      session = { ...session, passengerCount: count };
      const summary = [
        `Pickup from ${session.pickupText}`,
        `heading to ${session.destinationText}`,
        `for ${session.customerName}`,
        `${count} ${count === 1 ? "passenger" : "passengers"}`,
      ].join(", ");
      gatherChoice(vr, "confirm", `To confirm: ${summary}. Press 1 or say yes to confirm, or press 2 or say no to start over.`);
      break;
    }

    case "confirm": {
      if (isAffirmative(speech, digits)) {
        try {
          const booking = await createPhoneBooking(pool, session);
          if (booking.driverOffered) {
            say(vr, `Booking confirmed, reference ${booking.reference}. We're finding your nearest available taxi now.`);
          } else {
            // Deliberately doesn't claim "all taxis are busy" — that's only
            // true for exhaustedReason "no-candidates"/"no-answer". A
            // "call-errors" outcome means drivers WERE available but the
            // outbound calls themselves failed (see System Logs), which is
            // an operational problem, not a fleet-availability one — either
            // way the caller gets the same neutral message, and staff see
            // the real cause in the dashboard.
            say(
              vr,
              `Booking confirmed, reference ${booking.reference}. We're having trouble confirming a driver right now — an operator will call you back shortly.`
            );
          }
        } catch (err) {
          console.error("[twilio] Failed to create phone booking", err);
          say(vr, "Sorry, something went wrong creating your booking. Please call back and try again.");
        }
        vr.hangup();
        break;
      }
      if (isNegative(speech, digits)) {
        await clearSessionAnswers(pool, callSid);
        gatherSpeech(vr, "pickup", "No problem, let's start over. Where would you like to be picked up from?");
        break;
      }
      await retryOrGiveUp("confirm", "Sorry, please press 1 or say yes to confirm, or press 2 or say no to start over.");
      break;
    }

    default: {
      gatherSpeech(vr, "pickup", "Let's start again. Where would you like to be picked up from?");
    }
  }

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
