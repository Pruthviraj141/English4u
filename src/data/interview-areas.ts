const categories = [
  { id: 'about', name: 'Self-introduction', prompts: [1, 2, 6, 17] },
  { id: 'strengths', name: 'Strengths and growth', prompts: [3, 9, 10, 11, 14] },
  { id: 'projects', name: 'Projects and teamwork', prompts: [4, 5, 7, 8, 12, 13, 15, 16, 18] },
  { id: 'java', name: 'Java and OOP', prompts: [1] },
  { id: 'python', name: 'Python', prompts: [2] },
  { id: 'sql', name: 'SQL and DBMS', prompts: [3, 11, 12, 14] },
  { id: 'os', name: 'Operating systems', prompts: [4, 14] },
  { id: 'networking', name: 'Networking', prompts: [5, 10, 13] },
  { id: 'apis', name: 'APIs and backend', prompts: [5, 10, 12, 13] },
  { id: 'frontend', name: 'Frontend and Git', prompts: [6, 7, 18] },
  { id: 'ml', name: 'Machine learning', prompts: [8, 9] },
  { id: 'rag', name: 'RAG and generative AI', prompts: [16, 17] },
  { id: 'debug', name: 'Software debugging', prompts: [10, 15, 18] },
]
export const interviewAreas = categories.map((category, index) => {
  const kind = index < 3 ? 'hr' : 'technical'
  return { ...category, kind, ids: category.prompts.map(number => `interview-${kind}-${String(number).padStart(2, '0')}`) }
})
