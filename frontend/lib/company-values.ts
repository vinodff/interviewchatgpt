/**
 * Published values of companies candidates often interview with, so behavioral answers can tie a story to the value it shows. Each list is the company's own wording, from the page
 * in `source`. Anything else the user types into the Company values field is used as written.
 */
export type CompanyValues = { key: string; label: string; aliases: readonly string[]; values: readonly string[]; source: string };

export const COMPANY_VALUES_LIMIT = 800;

export const COMPANY_VALUES: readonly CompanyValues[] = [
  {
    key: "amazon", label: "Amazon Leadership Principles", aliases: ["amazon", "aws", "amazon web services"],
    values: ["Customer Obsession", "Ownership", "Invent and Simplify", "Are Right, A Lot", "Learn and Be Curious", "Hire and Develop the Best", "Insist on the Highest Standards", "Think Big", "Bias for Action", "Frugality", "Earn Trust", "Dive Deep", "Have Backbone; Disagree and Commit", "Deliver Results", "Strive to be Earth's Best Employer", "Success and Scale Bring Broad Responsibility"],
    source: "https://www.amazon.jobs/en/principles",
  },
  {
    key: "meta", label: "Meta's core values", aliases: ["meta", "facebook", "instagram", "whatsapp"],
    values: ["Move Fast", "Focus on Long-Term Impact", "Build Awesome Things", "Live in the Future", "Be Direct and Respect Your Colleagues", "Meta, Metamates, Me"],
    source: "https://www.metacareers.com/culture",
  },
  {
    key: "microsoft", label: "Microsoft's values and culture", aliases: ["microsoft"],
    values: ["Respect", "Integrity", "Accountability", "Growth mindset", "Customer obsessed", "Diverse and inclusive", "One Microsoft"],
    source: "https://www.microsoft.com/en-us/legal/compliance/sbc",
  },
  {
    key: "infosys", label: "Infosys values (C-LIFE)", aliases: ["infosys"],
    values: ["Client Value", "Leadership by Example", "Integrity and Transparency", "Fairness", "Excellence"],
    source: "https://www.infosys.com/careers/culture/our-values",
  },
  {
    key: "tcs", label: "TCS values", aliases: ["tcs", "tata consultancy services", "tata consultancy"],
    values: ["Leading Change", "Integrity", "Respect for the Individual", "Excellence", "Learning and Sharing"],
    source: "https://www.tcs.com/careers/india/articles/india-culture",
  },
  {
    key: "flipkart", label: "Flipkart values", aliases: ["flipkart"],
    values: ["Audacity", "Bias for Action", "Customer First", "Integrity", "Inclusion"],
    source: "https://flipkartearlycareers.hirepro.in/",
  },
];

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The known values for a company name as typed ("Amazon", "AWS India", "Tata Consultancy Services"). */
export function companyValuesFor(company: string): CompanyValues | null {
  const name = ` ${normalize(company)} `;
  if (!name.trim()) return null;
  return COMPANY_VALUES.find(entry => entry.aliases.some(alias => name.includes(` ${alias} `))) ?? null;
}

/** The text that goes into the Company values field for a known company. */
export function valuesText(entry: CompanyValues): string {
  return `${entry.label}: ${entry.values.join("; ")}.`.slice(0, COMPANY_VALUES_LIMIT);
}

/** One line of plain text, bounded: what the field stores and the server accepts. */
export function cleanValues(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, COMPANY_VALUES_LIMIT) : "";
}
