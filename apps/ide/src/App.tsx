import "./app.css";
import { Workspace } from "./Workspace";

export function App() {
  return (
    <main>
      <header>
        <h1>Klisson IDE</h1>
        <p>
          Early preview: write one C17 file and run it in this browser. Nothing is saved yet, so
          copy your code before you close the page.
        </p>
      </header>
      <Workspace />
    </main>
  );
}
