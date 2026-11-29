// A lecke végi menet számolása DOM és állapot nélkül: leckekvíz összeállítása, eredmény, egy mondatos review.
import { localDateKey } from "./dates.js";

export const REVIEW_MAX_LENGTH = 280;

// Keverés cserélhető véletlenforrással, hogy a teszt kiszámítható legyen.
function shuffled(items, random) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));
    [copy[index], copy[pick]] = [copy[pick], copy[index]];
  }
  return copy;
}

// Előbb a lecke saját feleletválasztós kérdései (kevert válaszokkal), utána az önellenőrző kérdések felidézésre.
export function lessonQuizItems(lessonId, quiz = [], check = [], random = Math.random) {
  const choices = shuffled(quiz.filter((question) => question.lesson === lessonId), random).map((question) => {
    const order = shuffled(question.options.map((_, index) => index), random);
    return {
      kind: "choice",
      source: question,
      question: question.question,
      options: order.map((index) => question.options[index]),
      correct: order.indexOf(question.correct),
      explanation: question.explanation,
    };
  });
  const recalls = check.map((item, index) => ({ kind: "recall", id: `check:${lessonId}:${index}`, question: item.q, answer: item.a }));
  return [...choices, ...recalls];
}

export const lessonQuizCount = (lessonId, quiz = [], check = []) => quiz.filter((question) => question.lesson === lessonId).length + check.length;

export function lessonQuizResult(answers) {
  const total = answers.length;
  const score = answers.filter((answer) => answer.correct).length;
  return { score, total, wrong: total - score, percent: total ? Math.round((score / total) * 100) : 0 };
}

const validReview = (review) => review && typeof review === "object" && review.lessonId && typeof review.text === "string";
const dayOf = (timestamp) => localDateKey(new Date(timestamp));

// Egy leckéhez naponta egy review: ugyanazon a napon az újabb mentés felülírja a korábbit.
export function saveLessonReview(list, { id, lessonId, text }, now = new Date()) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, REVIEW_MAX_LENGTH);
  const reviews = (Array.isArray(list) ? list : []).filter(validReview);
  if (!clean || !lessonId) return reviews;
  const today = localDateKey(now);
  const existing = reviews.find((review) => review.lessonId === lessonId && dayOf(review.createdAt) === today);
  if (existing) return reviews.map((review) => (review === existing ? { ...review, text: clean, updatedAt: now.toISOString() } : review));
  return [...reviews, { id: String(id), lessonId, text: clean, createdAt: now.toISOString() }];
}

// A lecke review-i, a legfrissebb elöl.
export function reviewsFor(list, lessonId) {
  return (Array.isArray(list) ? list : [])
    .filter((review) => validReview(review) && review.lessonId === lessonId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export const todaysReview = (list, lessonId, now = new Date()) => reviewsFor(list, lessonId).find((review) => dayOf(review.createdAt) === localDateKey(now)) || null;
