import { jsPDF } from "jspdf";

interface SlideData {
  title: string;
  bulletPoints: string[];
  imageUrl?: string;
  layout?: "image-right" | "image-left" | "image-top" | "image-bottom" | "full-image";
}

export type ThemeName = "Modern" | "Classic" | "Technical" | "Creative" | "Cinematic";

async function imageUrlToBase64(url: string, retries = 3): Promise<string | null> {
  if (url.startsWith('data:')) return url;
  
  for (let i = 0; i < retries; i++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);

      const response = await fetch(url, { 
        referrerPolicy: "no-referrer",
        signal: controller.signal 
      });
      clearTimeout(timeoutId);

      if (response.status === 429) {
        await new Promise(resolve => setTimeout(resolve, 2000 * (i + 1)));
        continue;
      }

      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch (error: any) {
      if (i === retries - 1) return null;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  return null;
}

const THEMES: Record<ThemeName, any> = {
  Cinematic: {
    primary: [0, 212, 255], // Cyan
    secondary: [139, 47, 255], // Violet
    textMain: [255, 255, 255],
    textSecondary: [200, 200, 220],
    bgMain: [5, 10, 24], // Deep Space Black
    bgAccent: [8, 15, 40], // Midnight Blue
    font: "helvetica",
    isDark: true
  },
  Modern: {
    primary: [79, 70, 229], // Indigo 600
    accent: [238, 242, 255], // Indigo 50
    textMain: [15, 23, 42], // Slate 900
    textSecondary: [71, 85, 105], // Slate 600
    bgMain: [255, 255, 255],
    bgAccent: [248, 250, 252],
    font: "helvetica",
  },
  Classic: {
    primary: [30, 58, 138], // Blue 900
    accent: [239, 246, 255], // Blue 50
    textMain: [17, 24, 39], // Gray 900
    textSecondary: [55, 65, 81], // Gray 700
    bgMain: [255, 255, 255],
    bgAccent: [249, 250, 251],
    font: "times",
  },
  Technical: {
    primary: [5, 150, 105], // Emerald 600
    accent: [236, 253, 245], // Emerald 50
    textMain: [6, 78, 59], // Emerald 900
    textSecondary: [6, 95, 70], // Emerald 800
    bgMain: [255, 255, 255],
    bgAccent: [240, 253, 244],
    font: "courier",
  },
  Creative: {
    primary: [219, 39, 119], // Pink 600
    accent: [255, 241, 242], // Pink 50
    textMain: [131, 24, 67], // Pink 900
    textSecondary: [157, 23, 77], // Pink 800
    bgMain: [255, 255, 255],
    bgAccent: [255, 251, 251],
    font: "helvetica",
  }
};

export async function generatePDF(topic: string, slides: SlideData[], themeName: ThemeName = "Cinematic") {
  console.log("Starting PDF generation for:", topic, "with theme:", themeName);
  
  const THEME = THEMES[themeName] || THEMES.Cinematic;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "in",
    format: [11, 6.18] // 16:9 approx
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // --- Title Slide ---
  // Background
  doc.setFillColor(THEME.bgMain[0], THEME.bgMain[1], THEME.bgMain[2]);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');
  
  // Decorative Glows
  if (THEME.isDark) {
    doc.setFillColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
    doc.setGState(new (doc as any).GState({ opacity: 0.15 }));
    doc.ellipse(pageWidth, 0, 5, 5, 'F');
    
    doc.setFillColor(THEME.secondary[0], THEME.secondary[1], THEME.secondary[2]);
    doc.ellipse(0, pageHeight, 4, 4, 'F');
    doc.setGState(new (doc as any).GState({ opacity: 1.0 }));
  } else {
    doc.setFillColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
    doc.setGState(new (doc as any).GState({ opacity: 0.1 }));
    doc.ellipse(pageWidth, 0, 4, 4, 'F');
    doc.ellipse(0, pageHeight, 3, 3, 'F');
    doc.setGState(new (doc as any).GState({ opacity: 1.0 }));
  }

  // Main Title
  doc.setFont(THEME.font, "bold");
  doc.setFontSize(54);
  doc.setTextColor(THEME.textMain[0], THEME.textMain[1], THEME.textMain[2]);
  
  const titleLines = doc.splitTextToSize(topic.toUpperCase(), pageWidth - 3);
  doc.text(titleLines, pageWidth / 2, pageHeight / 2 - 0.2, { align: "center" });

  // Subtitle / Accent Line
  const accentColor = THEME.secondary || THEME.primary;
  doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.setLineWidth(0.05);
  doc.line(pageWidth / 2 - 1.5, pageHeight / 2 + 0.5, pageWidth / 2 + 1.5, pageHeight / 2 + 0.5);

  doc.setFont(THEME.font, "italic");
  doc.setFontSize(18);
  doc.setTextColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
  doc.text("Futuristic Academic Synthesis", pageWidth / 2, pageHeight / 2 + 1.1, { align: "center" });

  // Footer on Title
  doc.setFont(THEME.font, "normal");
  doc.setFontSize(10);
  doc.setTextColor(THEME.textSecondary[0], THEME.textSecondary[1], THEME.textSecondary[2]);
  doc.text("Created by M. Goutham | Generated by RogImg.ai", pageWidth / 2, pageHeight - 0.5, { align: "center" });

  // --- Content Slides ---
  let slideNum = 1;
  for (const slide of slides) {
    doc.addPage();
    
    // Background
    doc.setFillColor(THEME.bgMain[0], THEME.bgMain[1], THEME.bgMain[2]);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    if (THEME.isDark) {
      // Subtle Glow for content slides
      doc.setFillColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
      doc.setGState(new (doc as any).GState({ opacity: 0.05 }));
      doc.ellipse(pageWidth, pageHeight / 2, 3, 3, 'F');
      doc.setGState(new (doc as any).GState({ opacity: 1.0 }));
    }

    // Glass Panel Effect (White border)
    doc.setDrawColor(255, 255, 255);
    doc.setGState(new (doc as any).GState({ opacity: 0.1 }));
    doc.rect(0.3, 0.3, pageWidth - 0.6, pageHeight - 0.6, 'S');
    doc.setGState(new (doc as any).GState({ opacity: 1.0 }));

    // Title
    doc.setFont(THEME.font, "bold");
    doc.setFontSize(32);
    doc.setTextColor(THEME.textMain[0], THEME.textMain[1], THEME.textMain[2]);
    doc.text(slide.title, 0.6, 0.9);

    // Accent Line
    doc.setDrawColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
    doc.setLineWidth(0.03);
    doc.line(0.6, 1.1, 1.8, 1.1);

    // Layout Logic
    let textX = 0.8;
    let textY = 1.8;
    let textWidth = pageWidth - 1.6;
    let imgX = 0.8;
    let imgY = 1.4;
    let imgWidth = 5.0;
    let imgHeight = 3.6;
    
    const layout = slide.layout || "image-right";

    if (slide.imageUrl) {
      try {
        const base64 = await imageUrlToBase64(slide.imageUrl);
        if (base64) {
          if (layout === "image-right") {
            imgX = pageWidth - imgWidth - 0.8;
            textWidth = pageWidth - imgWidth - 2.2;
          } else if (layout === "image-left") {
            imgX = 0.8;
            textX = imgWidth + 1.4;
            textWidth = pageWidth - imgWidth - 2.2;
          } else if (layout === "image-top") {
            imgX = (pageWidth - imgWidth) / 2;
            imgY = 1.3;
            imgHeight = 2.2;
            textY = imgY + imgHeight + 0.5;
          } else if (layout === "image-bottom") {
            imgX = (pageWidth - imgWidth) / 2;
            imgY = pageHeight - imgHeight - 0.8;
            imgHeight = 2.2;
          } else if (layout === "full-image") {
            imgWidth = pageWidth - 1.6;
            imgHeight = pageHeight - 2.2;
            imgX = 0.8;
            imgY = 1.4;
            textWidth = 0;
          }

          if (layout !== "full-image" || !slide.bulletPoints.length) {
            // Image Border Glow
            doc.setDrawColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
            doc.setGState(new (doc as any).GState({ opacity: 0.3 }));
            doc.rect(imgX - 0.05, imgY - 0.05, imgWidth + 0.1, imgHeight + 0.1, 'S');
            doc.setGState(new (doc as any).GState({ opacity: 1.0 }));
            
            doc.addImage(base64, "JPEG", imgX, imgY, imgWidth, imgHeight);
          }
        }
      } catch (err) {
        console.warn("Failed to add image to PDF slide", err);
      }
    }

    // Bullet Points
    if (textWidth > 0) {
      doc.setFont(THEME.font, "normal");
      doc.setFontSize(18);
      doc.setTextColor(THEME.textSecondary[0], THEME.textSecondary[1], THEME.textSecondary[2]);
      
      let yPos = textY;
      for (const point of slide.bulletPoints) {
        // Neon Bullet Icon
        doc.setFillColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
        doc.ellipse(textX, yPos - 0.15, 0.04, 0.04, 'F');
        
        const lines = doc.splitTextToSize(point, textWidth);
        doc.text(lines, textX + 0.25, yPos);
        yPos += (lines.length * 0.35) + 0.2;
      }
    }

    // Footer / Slide Number
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 120);
    doc.text(`SLIDE ${slideNum} • ${topic.toUpperCase()}`, 0.6, pageHeight - 0.4);
    doc.setTextColor(THEME.primary[0], THEME.primary[1], THEME.primary[2]);
    doc.text("RogImg.ai | Academic Archive", pageWidth - 2.5, pageHeight - 0.4);
    
    slideNum++;
  }

  const fileName = `${topic.replace(/[^a-z0-9]/gi, "_")}_RogImg.pdf`;
  doc.save(fileName);
  console.log("Enhanced PDF download triggered");
}
