// Skillboost pilot reply library. Reply bodies are the founder's text, sent exactly as written.

export interface SeedReply {
  key: string;
  title: string;
  menuLabel: string;
  menuOrder: number;
  keywords: string[];
  body: string;
}

export const skillboostReplies: SeedReply[] = [
  {
    key: "data",
    title: "Data Analytics Training",
    menuLabel: "Data Analytics",
    menuOrder: 1,
    keywords: ["data analytics", "data analysis", "data analyst", "analytics", "power bi", "powerbi"],
    body: `*Hi, thanks for your interest in our Data Analytics Training.*

*Duration:* 6 Weeks

*Cost: N70,000*

*Bonus:* 2 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Tools You’ll Learn:* Excel, PowerBi and AI

*Link to Learn More and Register:*
https://skillboostafrica.com/data`,
  },
  {
    key: "cybersecurity",
    title: "Cybersecurity Training",
    menuLabel: "Cybersecurity",
    menuOrder: 2,
    keywords: ["cybersecurity", "cyber security", "cyber", "ethical hacking", "hacking"],
    body: `*Hi, thanks for your interest in our Cybersecurity Training.*

*Duration:* 10 Weeks

*Cost: N150,000*

*Bonus:* 3 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Link to Learn More and Register:*
https://skillboostafrica.com/cybersecurity`,
  },
  {
    key: "ai-automation",
    title: "AI Automation Training",
    menuLabel: "AI Automation",
    menuOrder: 3,
    keywords: ["ai automation", "automation", "n8n", "make com"],
    body: `*Hi, thanks for your interest in our AI Automation Training.*

*Duration:* 6 Weeks

*Cost: N100,000*

*Bonus:* 2 Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Tools You’ll Learn:* N8N and Make

*Link to Learn More and Register:*
https://skillboostafrica.com/ai-automation`,
  },
  {
    key: "web",
    title: "Web Development Training",
    menuLabel: "Web Development",
    menuOrder: 4,
    keywords: ["web development", "web developer", "web dev", "website", "frontend", "front end", "web design"],
    body: `*Hi, thanks for your interest in our Web Development Training.*

*Duration:* 10 Weeks

*Cost: N100,000*

*Bonus:* 2 Foreign Internships + Mentorship + Free Unlimited Internet + Job Links, etc.

*Link to Learn More and Register:*
https://skillboostafrica.com/fed`,
  },
  {
    key: "basic-computer",
    title: "Basic Computer Training",
    menuLabel: "Basic Computer Training",
    menuOrder: 5,
    keywords: [
      "basic computer", "computer training", "computer appreciation", "computer basics",
      "computer course", "ms word", "microsoft word", "typing",
    ],
    body: `*Hi, thanks for your interest in our Basic Computer Training Course. The duration of the training is 2 weeks.*

*Fee:* N25,000

*Tools you will Learn:* Microsoft Word, Excel, PowerPoint, Internet, AI and Typing.

*Click Here To REGISTER:* https://skillboostafrica.com/ca`,
  },
];
