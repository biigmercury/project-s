import type { UpdateBusinessContextInput } from "@/lib/api/contract";
import { AI_CONTEXT_LIMITS as L } from "@/lib/domain/limits";

/**
 * Field errors for the AI settings form, keyed like the API's 422 `fields`
 * ("about", "catalog.2.name", "faqs.0.answer", "handoffTopics").
 * Shared by the form and the mock backend so both enforce the same limits.
 */
export function validateBusinessContext(input: UpdateBusinessContextInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const max = (key: string, value: string, limit: number) => {
    if (value.length > limit) errors[key] = `${value.length - limit} characters over the ${limit} limit.`;
  };

  max("about", input.about, L.about);
  if (input.catalog.length > L.catalogItems) errors.catalog = `Add at most ${L.catalogItems} products.`;
  input.catalog.forEach((item, i) => {
    if (!item.name.trim()) errors[`catalog.${i}.name`] = "Give this product a name, or remove the row.";
    max(`catalog.${i}.name`, item.name, L.itemName);
    max(`catalog.${i}.price`, item.price, L.itemPrice);
    max(`catalog.${i}.details`, item.details, L.itemDetails);
  });
  if (input.faqs.length > L.faqs) errors.faqs = `Add at most ${L.faqs} questions.`;
  input.faqs.forEach((faq, i) => {
    if (!faq.question.trim()) errors[`faqs.${i}.question`] = "Write the question, or remove the row.";
    if (!faq.answer.trim()) errors[`faqs.${i}.answer`] = "Write the answer the AI should give.";
    max(`faqs.${i}.question`, faq.question, L.question);
    max(`faqs.${i}.answer`, faq.answer, L.answer);
  });
  max("hours", input.hours, L.hours);
  max("deliveryAndPayment", input.deliveryAndPayment, L.deliveryAndPayment);
  max("greeting", input.greeting, L.greeting);
  if (input.handoffTopics.length > L.handoffTopics) errors.handoffTopics = `Add at most ${L.handoffTopics} topics.`;
  if (input.handoffTopics.some((t) => t.length > L.handoffTopic)) {
    errors.handoffTopics = `Keep each topic under ${L.handoffTopic} characters.`;
  }
  return errors;
}
