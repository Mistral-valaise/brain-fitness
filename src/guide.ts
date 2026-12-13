export const helpTexts = [
  // 0: Pattern recall
  "Merke dir die Punkte. Verdecke das Muster und tippe alle gemerkten Felder in beliebiger Reihenfolge an. Ein falsches Feld beendet die Aufgabe.|Remember the dots. Hide the pattern and tap all remembered cells in any order. One wrong cell ends the question.|Mémorise les points. Masque le motif et touche les cases dans l’ordre de ton choix. Une erreur termine la question.|Memoriza los puntos. Oculta el patrón y toca las casillas en cualquier orden. Un error termina la pregunta.",
  // 1: Odd one out
  "Tippe den abweichenden Pfeil an. Wenn oben ein Zielpfeil steht, suche genau diese Richtung.|Tap the odd arrow. If a target arrow appears above, find that exact direction.|Touche la flèche différente. Si une flèche cible apparaît en haut, retrouve cette direction.|Toca la flecha distinta. Si ves una flecha objetivo arriba, busca esa dirección.",
  // 2: Mental math
  "Rechne im Kopf und wähle das Ergebnis. Punkt vor Strich! 3 × 4 + 2 = 14.|Choose the result. Multiply before adding. 3 × 4 + 2 = 14.|Choisis le résultat. Multiplie avant d’additionner. 3 × 4 + 2 = 14.|Elige el resultado. Multiplica antes de sumar. 3 × 4 + 2 = 14.",
  // 3: Sequences
  "Vergleiche die Abstände. Bei 2, 5, 9, 14 folgt nach +3, +4, +5 nun +6, also 20. Später wechseln sich zwei Muster ab.|Compare the gaps. For 2, 5, 9, 14 the steps +3, +4, +5 lead to +6, so pick 20. Later two patterns alternate.|Compare les écarts. Pour 2, 5, 9, 14 les pas +3, +4, +5 donnent ensuite +6, donc 20. Deux motifs alternent ensuite.|Compara las diferencias. En 2, 5, 9, 14 los pasos +3, +4, +5 llevan a +6, o sea 20. Después se alternan dos patrones.",
  // 4: Missing number
  "Ersetze das Fragezeichen. Bei (? + 2) × 3 = 15 teilst du zuerst durch 3 und ziehst 2 ab. Wähle 3.|Find the missing value. For (? + 2) × 3 = 15 divide by 3, then subtract 2. Choose 3.|Trouve la valeur manquante. Pour (? + 2) × 3 = 15 divise par 3 puis retire 2. Choisis 3.|Busca el valor que falta. En (? + 2) × 3 = 15 divide entre 3 y resta 2. Elige 3.",
  // 5: N-back
  "Vergleiche den aktuellen Buchstaben mit dem vor N Schritten. Bei A → B → A ist das letzte A bei 2-back gleich, bei 1-back anders. Merke dir zuerst N Buchstaben, dann folgen Vergleiche.|Compare the current letter with the one N steps back. In A → B → A the last A is Same for 2-back and Different for 1-back. Memorize N letters first, then compare.|Compare la lettre actuelle à celle présentée N positions avant. Dans A → B → A, le dernier A est identique en 2-back et différent en 1-back. Mémorise N lettres puis compare.|Compara la letra actual con la de hace N pasos. En A → B → A la última A es igual en 2-back y distinta en 1-back. Memoriza N letras y luego compara.",
  // 6: Color focus
  "Wähle die Farbe der Schrift. Steht ROT in blauer Schrift, tippe auf Blau.|Choose the ink color. If RED appears in blue, tap Blue.|Choisis la couleur de l’encre. Si ROUGE est écrit en bleu, touche Bleu.|Elige el color de la tinta. Si ROJO aparece en azul, toca Azul.",
  // 7: Orbit Merge
  "Wische in eine Richtung. Gleiche Steine verschmelzen einmal pro Zug. 8 + 8 wird 16. Nach jedem gültigen Zug erscheint ein Stein. Erreiche das Ziel, bevor das Brett blockiert.|Swipe to slide the board. Matching tiles merge once per turn. Two 8s become 16. Each valid move adds a tile. Reach the target before you run out of moves.|Glisse dans une direction. Deux 8 fusionnent en 16 une fois par tour. Chaque coup valide ajoute une tuile. Atteins la cible avant le blocage.|Desliza en una dirección. Dos ochos se unen en 16 una vez por turno. Cada movimiento válido añade una ficha. Alcanza la meta antes de quedarte sin movimientos.",
  // 8: Sudoku
  "Jede Ziffer von 1 bis 9 gehört genau einmal in jede Zeile, Spalte und jeden 3×3-Block. Wähle eine freie Zelle und eine Zahl. Notizen markieren Kandidaten. Tipp füllt die Zelle.|Use 1–9 once per row, column and 3×3 box. Select a blank and a number. Notes mark candidates. Hint fills the cell.|Place les chiffres de 1 à 9 une fois par ligne, colonne et bloc de 3×3. Choisis une case et un chiffre. Notes marque les possibilités. Indice remplit la case.|Usa los números del 1 al 9 una vez por fila, columna y bloque de 3×3. Elige una casilla y un número. Notas marca opciones. Pista rellena la casilla.",
  // 9: Breathing
  "Atme beim Wachsen ein, beim Schrumpfen aus. Passe die Sekunden an. Null überspringt eine Haltephase. Pausiere jederzeit und höre bei Unwohlsein auf.|Inhale as the circle grows, exhale as it shrinks. Set the seconds. Zero skips a hold. Pause anytime and stop if uncomfortable.|Inspire quand le cercle grandit et expire quand il rétrécit. Règle les secondes. Zéro saute une pause. Arrête en cas de gêne.|Inhala al crecer el círculo y exhala al reducirse. Ajusta los segundos. Cero omite una pausa. Para si te incomoda.",
  // 10: Training rooms
  "Erstelle deinen Avatar, wähle 1 bis 6 Spiele für deine Session-Playlist und teile den 6-Zeichen-Code oder QR-Code. Ab zwei Spielern startet der Host. Nach allen Sessions gewinnt die höchste Gesamtwertung auf dem Podium!|Build your avatar, pick 1 to 6 games for your session playlist and share the 6-character code or QR code. The host starts with at least two players. After all sessions, the top total score wins the podium!|Crée ton avatar, choisis 1 à 6 jeux pour ta playlist et partage le code à 6 caractères ou le QR code. L’hôte lance dès deux joueurs. Le meilleur score total monte sur le podium !|Crea tu avatar, elige de 1 a 6 juegos y comparte el código de 6 caracteres o el QR. El anfitrión empieza con dos o más jugadores. ¡La mejor puntuación total gana el podio!",
  // 11: Pattern recall in room
  "Merke dir die Punkte und verdecke sie. Tippe alle gemerkten Felder an. Erneutes Tippen korrigiert die Auswahl. Bestätige mit Weiter.|Remember the dots and hide them. Tap each remembered cell. Tap again to undo. Press Next to submit.|Mémorise les points et masque-les. Touche les cases de mémoire. Touche à nouveau pour corriger. Valide avec Suivant.|Memoriza los puntos y ocúltalos. Toca cada casilla recordada. Vuelve a tocar para corregir. Confirma con Siguiente.",
  // 12: Schulte Grid (game 7)
  "Tippe alle Zahlen der Reihe nach an — beginnend bei 1 aufwärts (oder auf höheren Stufen rückwärts). Halte den Blick möglichst ruhig in der Mitte des Rasters.|Tap all numbers in sequence — starting from 1 upwards (or backwards on higher levels). Keep your eyes centered on the grid to train peripheral scanning.|Touche tous les nombres dans l’ordre — de 1 vers le haut (ou en sens inverse aux niveaux élevés). Garde le regard au centre de la grille.|Toca todos los números en orden — desde 1 hacia arriba (o al revés en niveles altos). Mantén la vista centrada en la cuadrícula.",
  // 13: Spatial Trail (game 8)
  "Merke dir die Reihenfolge der nummerierten Felder. Ab Stufe 6 tippst du den Pfad rückwärts ab!|Remember the exact order of the highlighted tiles. From level 6 onwards, replay the path in reverse order!|Mémorise l’ordre exact des cases éclairées. À partir du niveau 6, rejoue le parcours en sens inverse !|Memoriza el orden exacto de las casillas iluminadas. ¡Desde el nivel 6, repite la ruta en orden inverso!",
  // 14: Color Shade (game 9)
  "Ein einzelnes Farbfeld weicht leicht von allen anderen ab. Tippe es so schnell wie möglich an. Aktiviere bei Bedarf die Muster-Hilfe für bessere Sichtbarkeit.|One tile has a slightly different shade than all others. Tap it as fast as you can. Enable Pattern Assist if you prefer shape cues alongside color.|Une seule case a une nuance légèrement différente. Touche-la vite. Active l’aide visuelle si tu préfères des repères de forme.|Una casilla tiene un matiz ligeramente distinto. Tócala rápido. Activa la ayuda de patrón si prefieres pistas de forma.",
  // 15: Reflex Go/No-Go (game 10)
  "Grünes Signal (GO): tippe sofort auf JETZT! Rotes oder gelbes Störsignal (STOPP): halte inne und tippe auf STOPP (oder warte den Timer ab).|Green signal (GO): tap GO immediately! Red or amber decoy (STOP): withhold and tap STOP (or wait out the bar).|Signal vert (GO) : touche GO tout de suite ! Signal rouge ou ambre (STOP) : retiens-toi et touche STOP (ou attends).|Señal verde (GO): ¡toca GO de inmediato! Señal roja o ámbar (STOP): frena y toca STOP (o espera).",
  // 16: Memory Pairs (game 11)
  "Präge dir die Positionen der Symbole ein und verdecke die Karten. Finde danach genau die beiden Karten mit dem gesuchten Ziel-Symbol.|Memorize the symbol positions, then flip the cards face down. Tap both cards matching the target symbol shown above.|Mémorise la position des symboles puis retourne les cartes. Touche les deux cartes correspondant au symbole cible.|Memoriza la posición de los símbolos y oculta las cartas. Toca las dos cartas que coinciden con el símbolo objetivo.",
];

export function guide(lang: () => number, home: () => void) {
  const tr = (s: string) => s.split("|")[lang()] ?? s.split("|")[0];
  const nav = document.querySelector<HTMLElement>("#tools")!,
    help = nav.querySelector("button")!,
    clock = nav.querySelector("time")!;
  const dialog = document.querySelector("dialog")!;
  const brand = document.querySelector<HTMLButtonElement>("#brand")!;
  brand.onclick = home;
  let topic = 0,
    started = 0,
    finished = 0;

  function update() {
    if (!started) return;
    const sec = Math.floor(((finished || performance.now()) - started) / 1000);
    clock.textContent =
      String(Math.floor(sec / 60)).padStart(2, "0") +
      ":" +
      String(sec % 60).padStart(2, "0");
  }
  function reset() {
    started = finished = 0;
    clock.textContent = "";
  }
  help.onclick = () => {
    dialog.querySelector("h2")!.textContent = tr(
      "So geht’s|How to play|Mode d’emploi|Cómo jugar",
    );
    dialog.querySelector("p")!.textContent = tr(
      helpTexts[topic] ?? helpTexts[0],
    );
    dialog.querySelector("button")!.textContent = tr(
      "Verstanden|Got it|Compris|Entendido",
    );
    dialog.querySelector("svg")!.toggleAttribute("hidden", topic !== 5);
    dialog.showModal();
  };
  dialog.querySelector("button")!.onclick = () => dialog.close();
  setInterval(update, 500);

  function show(id: number) {
    topic = id;
    nav.hidden = id < 0;
    brand.setAttribute("aria-label", tr("Zur Startseite|Home|Accueil|Inicio"));
    help.textContent = "?  " + tr("Hilfe|Help|Aide|Ayuda");
    if (id < 0) reset();
  }
  return {
    show,
    reset,
    start() {
      started = performance.now();
      finished = 0;
      update();
    },
    finish() {
      if (started && !finished) finished = performance.now();
      update();
    },
    elapsedMs() {
      if (!started) return 0;
      return Math.max(0, Math.round((finished || performance.now()) - started));
    },
  };
}
