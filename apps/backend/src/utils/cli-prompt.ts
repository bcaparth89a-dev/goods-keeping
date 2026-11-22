import readline from "node:readline";

let pipedLines: string[] | null = null;
let pipedIndex = 0;

async function readNextPipedLine(): Promise<string> {
  if (pipedLines === null) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    const fullText = Buffer.concat(chunks).toString("utf8");
    pipedLines = fullText.split(/\r?\n/).map((l) => l.trim());
  }

  if (pipedIndex < pipedLines.length) {
    const line = pipedLines[pipedIndex++];
    return line;
  }
  return "";
}

export async function prompt(questionText: string): Promise<string> {
  process.stdout.write(questionText);

  if (!process.stdin.isTTY) {
    const line = await readNextPipedLine();
    return line;
  }

  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    rl.question("", (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

export async function promptHidden(questionText: string): Promise<string> {
  process.stdout.write(questionText);

  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    const line = await readNextPipedLine();
    return line;
  }

  // Interactive TTY mode: Hide password input completely (no characters printed)
  return new Promise((resolve) => {
    const stdin = process.stdin;

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let password = "";

    const onData = (ch: string) => {
      for (let i = 0; i < ch.length; i++) {
        const char = ch[i];
        const code = char.charCodeAt(0);

        // Enter key (CR \r or LF \n)
        if (char === "\r" || char === "\n" || code === 13 || code === 10) {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(password);
          return;
        }

        // Ctrl+C (SIGINT / ETX)
        if (char === "\u0003" || code === 3) {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          process.exit(130);
        }

        // Ctrl+D (EOF / EOT)
        if (char === "\u0004" || code === 4) {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(password);
          return;
        }

        // Backspace (BS 8 or DEL 127)
        if (char === "\u0008" || char === "\u007f" || code === 8 || code === 127) {
          if (password.length > 0) {
            password = password.slice(0, -1);
          }
          continue;
        }

        // Ignore ANSI escape codes (arrows, home, end, etc.)
        if (char === "\u001b") {
          while (i < ch.length && ch[i] !== "m" && ch[i] !== "~" && !/[a-zA-Z]/.test(ch[i])) {
            i++;
          }
          continue;
        }

        // Printable characters - DO NOT ECHO
        if (code >= 32) {
          password += char;
        }
      }
    };

    stdin.on("data", onData);
  });
}

export function closePrompt() {
  pipedLines = null;
  pipedIndex = 0;
}
