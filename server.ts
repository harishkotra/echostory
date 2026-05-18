import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Type } from "@google/genai";
import * as dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());
const PORT = 3000;

// Gemini Initialization
let aiInstance: GoogleGenAI | null = null;
function getAI() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not set in the environment variables.");
    }
    aiInstance = new GoogleGenAI({ 
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiInstance;
}

// Real-time state
interface GameRoom {
  id: string;
  players: { userId: string; name: string; ws: WebSocket }[];
  status: 'waiting' | 'playing' | 'finished';
  currentTurnIndex: number;
  config: { 
    mode: 'rounds' | 'duration'; 
    value: number;
    difficulty: 'easy' | 'medium' | 'hard';
  };
  startTime?: number;
  segments: { userId: string; userName: string; text: string }[];
}

const rooms = new Map<string, GameRoom>();

// API Endpoints
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/game/finalize", async (req, res) => {
  const { roomId, segments, difficulty } = req.body;
  const fullStory = segments.map((s: any) => `${s.userName}: ${s.text}`).join("\n");

  try {
    const ai = getAI();
    const difficultyContext = difficulty === 'hard' 
      ? "Encourage creative and unexpected plot twists, complex character motivations, and non-linear narrative elements."
      : difficulty === 'medium'
      ? "Focus on a balanced narrative with clear character arcs and consistent logical flow."
      : "Focus on simple, clear, and logical storytelling with basic themes.";

    const storyPrompt = `You are an expert story analyzer. Here is a collaborative story recorded by multiple people:\n\n${fullStory}\n\nDifficulty Level: ${difficulty}\nContext for analyzing: ${difficultyContext}\n\nTasks:\n1. Generate a 2-sentence synopsis based on this level.\n2. Generate a 4-panel storyboard description (text only).\nReturn as JSON.`;
    
    const storyResponse = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ role: "user", parts: [{ text: storyPrompt }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            synopsis: { type: Type.STRING },
            storyboard: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          }
        }
      }
    });

    const storyData = JSON.parse(storyResponse.text || "{}");

    // NOTE: Image generation logic would go here if using a specific SDK, 
    // but for now we'll simulate or use a stable placeholder if Gemini Image isn't ready.
    // In this environment, we can use the 'generate_image' tool or just link it.
    // Since I can't call tools inside an API route, I'll provide a high-quality placeholder 
    // or use a base64 from a previous generation if I had one. 
    // Actually, I'll just return the metadata and the client handles it or 
    // I can generate it via another service if available.

    res.json({
      synopsis: storyData.synopsis,
      storyboard: storyData.storyboard,
      posterUrl: `https://images.unsplash.com/photo-1550684848-fac1c5b4e853?auto=format&fit=crop&q=80&w=1080` // Placeholder for now
    });
  } catch (error) {
    console.error("AI Generation Error:", error);
    res.status(500).json({ error: "Failed to generate story results" });
  }
});

// Vite Middleware
async function init() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // WebSocket Setup
  const wss = new WebSocketServer({ server });

  wss.on("connection", (ws) => {
    let currentRoomId: string | null = null;
    let userId: string | null = null;

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());

        switch (message.type) {
          case "JOIN_ROOM": {
            const { roomId, userId: uid, name } = message;
            currentRoomId = roomId;
            userId = uid;
            
            if (!rooms.has(roomId)) {
              rooms.set(roomId, {
                id: roomId,
                players: [],
                status: 'waiting',
                currentTurnIndex: 0,
                config: { 
                  mode: 'rounds', 
                  value: 8,
                  difficulty: 'medium'
                },
                segments: []
              });
            }
            
            const room = rooms.get(roomId)!;
            if (!room.players.find(p => p.userId === uid)) {
              room.players.push({ userId: uid, name, ws });
            }
            
            broadcastToRoom(roomId, { type: "ROOM_UPDATE", room: serializeRoom(room) });
            break;
          }

          case "START_GAME": {
            if (!currentRoomId) return;
            const room = rooms.get(currentRoomId)!;
            if (message.config) {
              room.config = { ...room.config, ...message.config };
            }
            room.status = 'playing';
            room.currentTurnIndex = 0;
            room.startTime = Date.now();
            broadcastToRoom(currentRoomId, { type: "GAME_STARTED", room: serializeRoom(room) });
            break;
          }

          case "SUBMIT_SEGMENT": {
            if (!currentRoomId) return;
            const { text, userName } = message;
            const room = rooms.get(currentRoomId)!;
            room.segments.push({ userId: userId!, userName, text });
            
            room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
            
            broadcastToRoom(currentRoomId, { 
              type: "SEGMENT_ADDED", 
              segment: { userName, text },
              nextTurnIndex: room.currentTurnIndex
            });
            break;
          }

          case "END_GAME": {
            if (!currentRoomId) return;
            const room = rooms.get(currentRoomId)!;
            room.status = 'finished';
            broadcastToRoom(currentRoomId, { type: "GAME_FINISHED", room: serializeRoom(room) });
            break;
          }
        }
      } catch (e) { console.error("WS error:", e); }
    });

    ws.on("close", () => {
      if (currentRoomId && userId) {
        const room = rooms.get(currentRoomId);
        if (room) {
          room.players = room.players.filter(p => p.userId !== userId);
          if (room.players.length === 0) {
            rooms.delete(currentRoomId);
          } else {
            broadcastToRoom(currentRoomId, { type: "ROOM_UPDATE", room: serializeRoom(room) });
          }
        }
      }
    });
  });

  function broadcastToRoom(roomId: string, message: any) {
    const room = rooms.get(roomId);
    if (!room) return;
    room.players.forEach(player => {
      if (player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(JSON.stringify(message));
      }
    });
  }

  function serializeRoom(room: GameRoom) {
    return {
      id: room.id,
      status: room.status,
      currentTurnIndex: room.currentTurnIndex,
      config: room.config,
      players: room.players.map(p => ({ userId: p.userId, name: p.name })),
      segments: room.segments
    };
  }
}

init();
