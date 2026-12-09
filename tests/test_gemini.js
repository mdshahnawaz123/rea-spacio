async function test() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.log('Skipping test_gemini.js: GEMINI_API_KEY environment variable not set.');
    return;
  }
  const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview'];
  
  for (const m of models) {
    console.log(`\nTesting ${m}...`);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Hello! Reply with: Key is valid.' }] }]
        })
      });
      const data = await res.json();
      console.log('Status:', res.status);
      if (res.status === 200) {
        console.log('Success text:', data.candidates?.[0]?.content?.parts?.[0]?.text);
      } else {
        console.log('Error:', data.error?.message || data);
      }
    } catch (e) {
      console.error('Fetch error:', e.message);
    }
  }
}
test();
