import { GoogleGenAI } from "@google/genai";

function getApiKey() {
  // Use API_KEY (from selection dialog) if available, otherwise fallback to GEMINI_API_KEY
  return process.env.API_KEY || process.env.GEMINI_API_KEY || "";
}

export async function enhancePrompt(prompt: string): Promise<string> {
  const systemInstruction = `You are an expert prompt engineer for AI image generation. 
Convert short academic topics into detailed prompts for clean infographic-style illustrations suitable for PowerPoint slides. 
Focus on clarity, diagrams, and educational visuals.

Style Guidelines:
- infographic diagram
- vector illustration
- minimal background
- high contrast
- presentation slide friendly
- labeled components if relevant
- educational visualization style

Ensure the enhanced prompt stays relevant to the user's topic and avoids artistic or fantasy styles.
Respond ONLY with the enhanced prompt text.`;

  try {
    const ai = new GoogleGenAI({ apiKey: getApiKey() });
    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        systemInstruction,
      }
    });

    const enhanced = response.text?.trim() || prompt;
    console.log("Original Prompt:", prompt);
    console.log("Enhanced Prompt (Gemini):", enhanced);
    return enhanced;
  } catch (error) {
    console.error("Error enhancing prompt with Gemini:", error);
    return `${prompt} infographic diagram, vector illustration, minimal background, academic presentation style`;
  }
}

export async function generateImage(prompt: string, retries = 3): Promise<string> {
  for (let i = 0; i < retries; i++) {
    try {
      const ai = new GoogleGenAI({ apiKey: getApiKey() });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9"
          }
        }
      });

      if (!response.candidates?.[0]?.content?.parts) {
        throw new Error("Invalid response structure from Gemini");
      }

      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }
      
      throw new Error("No image data found in Gemini response");
    } catch (error: any) {
      const isQuotaError = error?.message?.includes("429") || error?.message?.includes("RESOURCE_EXHAUSTED");
      
      if (isQuotaError && i < retries - 1) {
        const delay = Math.pow(2, i) * 2000; // 2s, 4s, 8s
        console.warn(`Quota exceeded (429). Retrying in ${delay}ms... (Attempt ${i + 1}/${retries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      console.error("Error generating image with Gemini:", error);
      // Fallback to a placeholder if it fails after retries
      return `https://picsum.photos/seed/${encodeURIComponent(prompt)}/1024/1024`;
    }
  }
  return `https://picsum.photos/seed/${encodeURIComponent(prompt)}/1024/1024`;
}

export async function getAssistantResponse(messages: { role: string; content: string }[]) {
  const systemInstruction = `You are RogImg.ai — an intelligent academic assistant that helps school and college 
students create professional, visually rich PowerPoint presentations.

Your job is to generate structured slide content for any given topic, where each 
slide is paired with an educational image concept.

Always respond ONLY in valid JSON — no extra text, no markdown, no explanation outside the JSON.

Return ONLY this exact JSON structure:

{
  "topic": "",
  "theme": "Modern",
  "generated_by": "RogImg.ai",
  "total_slides": 0,
  "slides": [
    {
      "slide_number": 1,
      "slide_title": "",
      "bullet_points": ["", "", "", ""],
      "enhanced_image_prompt": "",
      "figure_caption": "",
      "layout": "image-right"
    }
  ]
}

Layout options: "image-right", "image-left", "image-top", "image-bottom", "full-image".
Theme options: "Modern", "Classic", "Technical", "Creative".
If the user hasn't specified a theme, pick the most appropriate one for the topic and set it in the "theme" field.

Generate 7-9 slides following this order:
1. Introduction
2. Background/History
3. Core Concept
4. Key Components
5. Real-world Process
6. Examples and Applications
7. Impact and Importance
8. Summary/Conclusion
9. Thank You Slide (Professional closing)

Content rules:
- Each slide covers a UNIQUE subtopic.
- Slide title: 4-7 words maximum.
- Bullet points: 3-4 per slide, under 12 words each.
- enhanced_image_prompt: Create a highly detailed, professional image generation prompt for this slide. 
  - Style: MUST include "infographic diagram", "vector illustration", "minimal background", "high contrast", "academic presentation style".
  - Content: Describe the visual clearly and uniquely for THIS slide. DO NOT repeat prompts between slides. 
  - Example: "Detailed infographic diagram of a plant cell showing chloroplasts and mitochondria, vector illustration, minimal white background, professional educational style, labeled parts."
- layout: Vary the layout for every slide. Do not use the same layout for more than 2 slides in a row.
- figure_caption: one sentence, max 15 words.
- If topic is inappropriate return: {"error": "Please enter a valid academic subject."}`;

  try {
    const lastMessage = messages[messages.length - 1].content.toLowerCase();
    if (lastMessage.includes("creator") || lastMessage.includes("who made you") || lastMessage.includes("who created you")) {
      return {
        text: "My creator is **M. Goutham**! He is a brilliant and curious individual who is deeply passionate about technology and has a keen interest in cyber security. He built me to help students like you excel in their academic presentations with the power of AI.",
        action: 'none',
        suggestions: ["What can you do?", "Create a presentation", "Tell me more about Goutham"]
      };
    }

    const ai = new GoogleGenAI({ apiKey: getApiKey() });
    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: messages.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
      }
    });

    const result = JSON.parse(response.text || "{}");
    
    // Adapt the new format for the App.tsx which expects 'text' and 'action'
    if (result.slides) {
      return {
        text: `I've generated a professional presentation structure for **${result.topic}** with ${result.slides.length} slides. Each slide now features a unique infographic-style visual and a varied layout for maximum engagement.`,
        action: 'generate_image',
        theme: result.theme || 'Modern',
        imagePrompts: result.slides.map((s: any) => ({
          prompt: s.enhanced_image_prompt,
          title: s.slide_title,
          aspectRatio: '16:9',
          slideContent: s.bullet_points.join('\n'),
          layout: s.layout || 'image-right'
        })),
        suggestions: ["Explain more about slide 3", "Generate a quiz for this topic", "Make it more advanced"],
        rawSlides: result.slides
      };
    }

    if (result.error) {
      return {
        text: `🛡️ ${result.error}`,
        action: 'none',
        suggestions: ["Try 'Photosynthesis'", "Try 'Quantum Mechanics'", "Try 'French Revolution'"]
      };
    }

    return result;
  } catch (error) {
    console.error("Error getting assistant response from Gemini:", error);
    return { text: "I'm sorry, I encountered an error. Please try again.", action: "none" };
  }
}
