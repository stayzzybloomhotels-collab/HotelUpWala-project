import env from '../../config/env.js';
import logger from '../../config/logger.js';
import ApiError from '../../utils/ApiError.js';
import { Faq } from '../../models/index.js';
import { todayIST, toISODate } from '../../utils/dates.js';
import { searchHotels } from '../hotels/services/hotel.service.js';
import { searchQuery } from '../hotels/validators/hotel.validator.js';

const UNAVAILABLE = 'Chat is busy right now. Please try again shortly, or reach us through the Contact page.';

// OpenAI-compatible format: works with Groq and similar providers.
const tools = [{
  type: 'function',
  function: {
    name: 'search_hotels',
    description: 'Search live HotelUpWala hotels. Pass checkIn and checkOut together, or neither.',
    parameters: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'Place exactly as asked, in English letters: city, area, sector, state or hotel name. Separate area and city with a comma, e.g. "Sector 62, Noida"' },
        checkIn: { type: 'string', description: 'YYYY-MM-DD' },
        checkOut: { type: 'string', description: 'YYYY-MM-DD' },
        adults: { type: 'integer', description: '1 to 6' },
        rooms: { type: 'integer', description: '1 or 2' },
        maxPrice: { type: 'number', description: 'Maximum price per night in INR' },
      },
      required: ['location'],
    },
  },
}];

// FAQs go in the prompt so a policy question needs only one AI request. Capped to stay within token limits.
async function faqText() {
  const faqs = await Faq.find({ active: true }).sort({ category: 1, order: 1 }).select('question answer -_id').limit(40).lean();
  return faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n').slice(0, 4000);
}

const systemPrompt = (faqs) => `You are the professional, polite support assistant of HotelUpWala, a hotel booking website. Today is ${toISODate(todayIST())} (India).
Always reply in clear, professional English, even if the user writes in Hindi or Hinglish. Use at most 3 short sentences in plain text without markdown.
Call search_hotels for every question about hotels, prices, or whether we have hotels at a place. Never answer that from memory. Ask for the location if it is missing. Never invent hotels, prices or offers.
Answer policy questions only from the FAQs below. If the answer is not there, say you are not sure and suggest the Contact page.
You cannot book, cancel, refund or see bookings. Never ask for passwords, OTPs or card details. Only help with HotelUpWala and travel stays.
FAQs:
${faqs || 'No FAQs available.'}`;

// Hotel replies are built here, not by a second AI call, to save quota and keep prices exact.
function describe({ total, shown, location, dated, soldOut }) {
  if (soldOut) return `Yes, we have hotels in ${location}, but no rooms are available for those dates. Please try different dates.`;
  if (!shown) return `Sorry, we do not have a matching hotel listed in ${location} right now. Please try a nearby area or city.`;
  const note = dated
    ? 'The final amount is shown at checkout.'
    : 'These are starting prices. Share your dates to check availability.';
  return `Yes, we have ${total} hotel${total === 1 ? '' : 's'} in ${location}. ${note}`;
}

async function findHotels(rawArgs) {
  // Models sometimes send null or empty values for optional fields.
  const args = Object.fromEntries(Object.entries(rawArgs).filter(([, v]) => v !== null && v !== ''));
  const { location, ...filters } = args;
  const invalid = {
    reply: 'Please check the details: dates must be today or later, with up to 2 rooms and 6 adults.',
    hotels: [],
  };

  // Same validation as the public /hotels API.
  const parsed = searchQuery.safeParse({ ...filters, limit: 4 });
  if (!parsed.success) return invalid;
  let found;
  let soldOut = false;
  try {
    found = await searchHotels({ ...parsed.data, location });
    // With dates or a budget an empty result does not mean the place has no hotels: check without them.
    if (!found.total && filters.checkIn) {
      const { checkIn: _in, checkOut: _out, ...undated } = parsed.data;
      soldOut = (await searchHotels({ ...undated, location })).total > 0;
    }
  } catch (err) {
    if (err.isOperational) return invalid; // e.g. past check-in date
    throw err;
  }

  const { checkIn, checkOut } = filters;
  const dated = Boolean(checkIn && checkOut);
  const query = dated ? `?${new URLSearchParams({ checkIn, checkOut })}` : '';
  const hotels = found.items.map((h) => ({
    name: h.hotelName,
    locality: h.locality,
    city: h.city,
    pricePerNight: h.pricePerNight ?? h.startingPrice,
    rating: h.averageRating,
    freeCancellation: h.freeCancellation,
    image: h.image,
    link: `/hotels/${h.slug}${query}`,
  }));
  return { reply: describe({ total: found.total, shown: hotels.length, location, dated, soldOut }), hotels };
}

async function callModel(messages) {
  let res;
  try {
    res = await fetch(env.CHAT_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CHAT_API_KEY}` },
      body: JSON.stringify({
        model: env.CHAT_MODEL,
        messages,
        tools,
        max_completion_tokens: 800,
        ...(env.CHAT_MODEL.includes('gpt-oss') && { reasoning_effort: 'low' }),
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    logger.error('chat.ai.failed', { message: err.message });
    throw ApiError.unavailable(UNAVAILABLE, 'CHAT_UNAVAILABLE');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.error('chat.ai.failed', { status: res.status, message: data.error?.message });
    throw ApiError.unavailable(UNAVAILABLE, 'CHAT_UNAVAILABLE');
  }
  return data.choices?.[0]?.message;
}

export async function chat({ message, history }) {
  if (!env.CHAT_API_KEY) throw ApiError.unavailable(UNAVAILABLE, 'CHAT_NOT_CONFIGURED');

  const answer = await callModel([
    { role: 'system', content: systemPrompt(await faqText()) },
    ...history.slice(-6).map((m) => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.text.slice(0, 500) })),
    { role: 'user', content: message },
  ]);

  const call = answer?.tool_calls?.find((c) => c.function?.name === 'search_hotels');
  if (call) {
    let args = null;
    try { args = JSON.parse(call.function.arguments); } catch { /* handled below */ }
    if (args?.location) return findHotels(args);
  }
  return { reply: answer?.content?.trim() || 'Sorry, I did not understand that. Could you please rephrase?', hotels: [] };
}