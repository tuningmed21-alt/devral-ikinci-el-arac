const jsonText = (value: string) => JSON.stringify(value).slice(1, -1);

/** SMS sağlayıcısının JSON gövdesindeki bütün desteklenen yer tutucularını doldurur. */
export function fillSmsTemplate(template: string, target: string, message: string): string {
  const phone = target.replace(/^\+90/, '');
  const values: Record<string, string> = {
    phone: jsonText(phone), to: jsonText(phone),
    message: jsonText(message), text: jsonText(message),
  };
  return template.replace(/\{\{(phone|to|message|text)\}\}|\{(phone|to|message|text)\}/g, (_match: string, double: string | undefined, single: string | undefined) => values[(double ?? single)!]!);
}
