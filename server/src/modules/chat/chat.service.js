import env from '../../config/env.js';
import logger from '../../config/logger.js';
import ApiError from '../../utils/ApiError.js';
import { Faq } from '../../models/index.js';
import { todayIST, toISODate } from '../../utils/dates.js';
import { searchHotels } from '../hotels/services/hotel.service.js';
import { searchQuery } from '../hotels/validators/hotel.validator.js';

const MAX_TOOL_ROUNDS = 3;
const UNAVAILABLE = 'Chat is unavailable right now. Please try again in a little while.';

const tools = [{
  functionDeclarations: [
    {
      name: 'search_hotels',
      description: 'Search live HotelUpWala hotels. Pass checkIn and checkOut together, or neither.',
      parameters: {
        type: 'OBJECT',
        properties: {
          city: { type: 'STRING', description: 'City name in English, e.g. Noida' },
          checkIn: { type: 'STRING', description: 'YYYY-MM-DD' },
          checkOut: { type: 'STRING', description: 'YYYY-MM-DD' },
          adults: { type: 'INTEGER', description: '1 to 6' },
          rooms: { type: 'INTEGER', description: '1 or 2' },
          maxPrice: { type: 'NUMBER', description: 'Maximum price per night in INR' },
        },
        required: ['city'],
      },
    },
    { name: 'get_faqs', description: 'HotelUpWala FAQs: booking, payment, cancellation, refunds.' },
  ],
}];

const systemPrompt = () => `You are the HotelUpWala website assistant. Today is ${toISODate(todayIST())} (India).
Reply in the user's language (Hindi, Hinglish or English), briefly, in plain text without markdown.
Use search_hotels for hotels and prices, and get_faqs for policy questions. Never invent hotels, prices, offers or policies; if the tools do not have it, say so and suggest the Contact page.
Ask for the city if it is missing. Without dates, prices are only starting prices. The final amount is shown at checkout.
You cannot book, cancel, refund or see anyone's bookings. Do not ask for passwords, OTPs or card details.
Only help with HotelUpWala and travel stays.`;

async function runTool(name, args = {}) {
  if (name === 'get_faqs') {
    const faqs = await Faq.find({ active: true }).sort({ category: 1, order: 1 }).select('question answer -_id').limit(40).lean();
    return { result: { faqs } };
  }
  if (name !== 'search_hotels') return { result: { error: 'Unknown tool' } };

  // Same validation as the public /hotels API, so the model cannot send unsupported values.
  const parsed = searchQuery.safeParse({ ...args, limit: 5 });
  if (!parsed.success) return { result: { error: parsed.error.issues.map((i) => i.message).join('; ') } };
  try {
    const { items, total } = await searchHotels(parsed.data);
    const { checkIn, checkOut } = args;
    const query = checkIn && checkOut ? `?${new URLSearchParams({ checkIn, checkOut })}` : '';
    const hotels = items.map((h) => ({
      name: h.hotelName,
      locality: h.locality,
      city: h.city,
      pricePerNight: h.pricePerNight ?? h.startingPrice,
      rating: h.averageRating,
      freeCancellation: h.freeCancellation,
      image: h.image,
      link: `/hotels/${h.slug}${query}`,
    }));
    return { result: { total, hotels }, hotels };
  } catch (err) {
    if (err.isOperational) return { result: { error: err.message } }; // e.g. past check-in date
    throw err;
  }
}

async function callGemini(contents) {
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt() }] },
        contents,
        tools,
        generationConfig: { maxOutputTokens: 1024 },
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    logger.error('chat.gemini.failed', { message: err.message });
    throw ApiError.unavailable(UNAVAILABLE, 'CHAT_UNAVAILABLE');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.error('chat.gemini.failed', { status: res.status, message: data.error?.message });
    throw ApiError.unavailable(UNAVAILABLE, 'CHAT_UNAVAILABLE');
  }
  return data.candidates?.[0]?.content;
}

export async function chat({ message, history }) {
  if (!env.GEMINI_API_KEY) throw ApiError.unavailable(UNAVAILABLE, 'CHAT_NOT_CONFIGURED');

  const contents = [...history, { role: 'user', text: message }]
    .map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  let hotels = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const content = await callGemini(contents);
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);

    if (!calls.length) {
      const reply = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
      return { reply: reply || 'Sorry, I did not understand that. Please ask in another way.', hotels };
    }

    contents.push(content); // send the model turn back unchanged (it carries thought signatures)
    const responses = [];
    for (const { id, name, args } of calls) {
      const out = await runTool(name, args);
      if (out.hotels) hotels = out.hotels;
      responses.push({ functionResponse: { ...(id && { id }), name, response: out.result } });
    }
    contents.push({ role: 'user', parts: responses });
  }
  throw ApiError.unavailable(UNAVAILABLE, 'CHAT_UNAVAILABLE');
}