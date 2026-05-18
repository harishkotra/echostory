# EchoStory

EchoStory is a collaborative voice-first storytelling experience. Friends join a "Circle," contribute voice fragments of a story, and watch as Gemini AI weaves their fragments into a cohesive chronicle with a generated storyboard.

<img width="1070" height="1050" alt="Screenshot at May 18 23-43-17" src="https://github.com/user-attachments/assets/df841a8c-71fd-4902-85c3-16800fd86aa0" />
<img width="1070" height="1053" alt="Screenshot at May 18 23-43-26" src="https://github.com/user-attachments/assets/ed8544a2-54a2-4f50-b8ee-912acb656a02" />


## Features

- **Voice-First Interaction**: Record your piece of the legend using standard Web Speech API and MediaRecorder.
- **Real-Time Collaboration**: Powered by WebSockets to synchronize story turns across participants.
- **AI Legend Weaving**: Uses Gemini 1.5 Flash to analyze collaborative fragments, generate a synopsis, and create a 4-panel visual storyboard.
- **Natural Aesthetics**: A "natural-cream" design language focused on focus and organic storytelling.
- **Difficulty Modes**: Influence the AI's narrative style (Easy, Medium, Hard/Twisted).

## Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Framer Motion (for animations).
- **Backend**: Node.js, Express, `ws` (WebSockets).
- **AI**: Google Gemini SDK (`@google/genai`).
- **Icons**: Lucide React.

## Architecture

```mermaid
graph TD
    UserA[User A] -- WebSocket --> Server(Express + WS Server)
    UserB[User B] -- WebSocket --> Server
    Server -- Manages --> GameState(Room State / Turns)
    UserA -- Segment --> Server
    Server -- Segments Array --> Gemini(Gemini 1.5 Flash)
    Gemini -- Synopsis/Storyboard --> Server
    Server -- Final Results --> Users(Broadast to Room)
```

## Getting Started

### Prerequisites

- Node.js 18+
- Gemini API Key

### Installation

1. **Clone and Install**
   ```bash
   git clone https://github.com/harishkotra/echostory.git
   cd echostory
   npm install
   ```

2. **Environment Setup**
   Create a `.env` file in the root:
   ```env
   GEMINI_API_KEY=your_api_key_here
   VITE_PRIVY_APP_ID=
   PRIVY_APP_SECRET=

   ```

3. **Run Development Server**
   ```bash
   npm run dev
   ```

## Key Code Snippets

### Real-time Turn Logic (Server)
```typescript
// server.ts
case "SUBMIT_SEGMENT": {
  const room = rooms.get(currentRoomId!);
  room.segments.push({ 
    userId: currentUserId!, 
    userName: message.userName, 
    text: message.text 
  });
  
  // Rotate Turn
  room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
  broadcastRoom(currentRoomId!);
  break;
}
```

### AI Story Finalization
```typescript
// server.ts
const storyPrompt = `You are an expert story analyzer. Here is a collaborative story... 
Tasks: 1. Generate a 2-sentence synopsis. 2. Generate a 4-panel storyboard.`;

const result = await model.generateContent(storyPrompt);
const data = JSON.parse(result.response.text());
```

## Contributing

Want to help weave more legends? Here are some features we'd love to see:

- [ ] **Character Avatars**: Generate unique AI avatars for players based on their contribution.
- [ ] **Background Soundscapes**: Use AI to generate ambient music that matches the mood of the story.
- [ ] **Branching Paths**: Allow the "Loop Master" to choose between two AI-suggested plot directions mid-story.
- [ ] **Export to PDF**: Generate a beautifully formatted digital book of the completed legend.
