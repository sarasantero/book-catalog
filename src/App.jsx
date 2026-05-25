import { useEffect, useState } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { supabase } from "./supabase";

export default function App() {
  const [user, setUser] = useState(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [isbn, setIsbn] = useState("");
  const [sortBy, setSortBy] = useState("dateAdded");
  const [books, setBooks] = useState([]);
  const [message, setMessage] = useState("");
  const [scannerOn, setScannerOn] = useState(false);
  const [selectedBook, setSelectedBook] = useState(null);
  const [shelfWidth, setShelfWidth] = useState(window.innerWidth - 80);

  const [editRating, setEditRating] = useState(0);
  const [editSpice, setEditSpice] = useState(0);
  const [editReview, setEditReview] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUser(data.user);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user || null);
      }
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) loadBooks();
  }, [user]);

  useEffect(() => {
    if (selectedBook) {
      setEditRating(selectedBook.rating || 0);
      setEditSpice(selectedBook.spice || 0);
      setEditReview(selectedBook.review || "");
    }
  }, [selectedBook]);

  useEffect(() => {
    function handleResize() {
      setShelfWidth(window.innerWidth - 80);
    }

    window.addEventListener("resize", handleResize);
    handleResize();

    return () => window.removeEventListener("resize", handleResize);
  }, []);

  async function login(e) {
    e.preventDefault();

    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword
    });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage("Logged in!");
    }
  }

  async function logout() {
    await supabase.auth.signOut();
    setBooks([]);
    setSelectedBook(null);
  }

  async function loadBooks() {
    const { data, error } = await supabase
      .from("books")
      .select("*")
      .order("date_added", { ascending: false });

    if (error) {
      setMessage(error.message);
      return;
    }

    setBooks(
      data.map((book) => ({
        id: book.id,
        isbn: book.isbn,
        title: book.title,
        authors: book.authors,
        publisher: book.publisher,
        publishedDate: book.published_date,
        pages: book.pages,
        binding: book.binding,
        cover: book.cover,
        rating: book.rating || 0,
        spice: book.spice || 0,
        review: book.review || "",
        dateAdded: book.date_added
      }))
    );
  }

  useEffect(() => {
    if (!scannerOn) return;

    const scanner = new Html5QrcodeScanner("reader", {
      fps: 10,
      qrbox: { width: 280, height: 160 }
    });

    scanner.render(
      async (decodedText) => {
        const scannedIsbn = cleanIsbn(decodedText).slice(0, 13);

        if (scannedIsbn.length === 10 || scannedIsbn.length === 13) {
          setScannerOn(false);
          await scanner.clear();
          setIsbn(scannedIsbn);
          addBook(scannedIsbn);
        }
      },
      () => {}
    );

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [scannerOn, books]);

  function cleanIsbn(value) {
    return value.replace(/[^0-9Xx]/g, "").toUpperCase();
  }

  function detectBinding(text) {
    const lower = String(text || "").toLowerCase();

    if (
      lower.includes("hardcover") ||
      lower.includes("hardback") ||
      lower.includes("hard cover")
    ) {
      return "hardcover";
    }

    if (
      lower.includes("paperback") ||
      lower.includes("mass market") ||
      lower.includes("softcover") ||
      lower.includes("soft cover")
    ) {
      return "paperback";
    }

    return "unknown";
  }

  function getBookHeight(book) {
    return book.binding === "hardcover" ? 220 : 195;
  }

  function getBookWidth(book) {
    const pages = Number(book.pages);

    if (!pages) return 42;
    if (pages < 200) return 32;
    if (pages < 300) return 38;
    if (pages < 450) return 44;
    if (pages < 600) return 50;
    if (pages < 800) return 56;
    return 62;
  }

  function getSortedBooks() {
    const sorted = [...books];

    if (sortBy === "title") {
      sorted.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    }

    if (sortBy === "author") {
      sorted.sort((a, b) => (a.authors || "").localeCompare(b.authors || ""));
    }

    if (sortBy === "dateAdded") {
      sorted.sort((a, b) => {
        const dateA = a.dateAdded ? new Date(a.dateAdded) : new Date(0);
        const dateB = b.dateAdded ? new Date(b.dateAdded) : new Date(0);
        return dateB - dateA;
      });
    }

    return sorted;
  }

  function makeShelves(bookList) {
    const shelves = [];
    let currentShelf = [];
    let currentWidth = 0;
    const gap = 5;
    const usableWidth = Math.max(260, shelfWidth);

    for (const book of bookList) {
      const width = getBookWidth(book);
      const neededWidth = width + gap;

      if (currentWidth + neededWidth > usableWidth && currentShelf.length > 0) {
        shelves.push(currentShelf);
        currentShelf = [];
        currentWidth = 0;
      }

      currentShelf.push(book);
      currentWidth += neededWidth;
    }

    if (currentShelf.length > 0) shelves.push(currentShelf);

    return shelves;
  }

  async function getAuthorNames(authorRefs = []) {
    const names = [];

    for (const author of authorRefs.slice(0, 4)) {
      try {
        const key = author.key || author.author?.key;
        if (!key) continue;

        const res = await fetch(`https://openlibrary.org${key}.json`);
        const data = await res.json();

        if (data.name) names.push(data.name);
      } catch {}
    }

    return names.length ? names.join(", ") : "Unknown author";
  }

  async function lookupBook(cleanedIsbn) {
    const editionUrl = `https://openlibrary.org/isbn/${cleanedIsbn}.json`;
    const editionRes = await fetch(editionUrl);

    if (editionRes.ok) {
      const edition = await editionRes.json();
      const authors = await getAuthorNames(edition.authors || []);

      return {
        isbn: cleanedIsbn,
        title: edition.title || "Unknown title",
        authors,
        publisher: edition.publishers?.join(", ") || "",
        publishedDate: edition.publish_date || "",
        pages: edition.number_of_pages || null,
        binding: detectBinding(
          `${edition.physical_format || ""} ${edition.title || ""}`
        ),
        cover: edition.covers?.[0]
          ? `https://covers.openlibrary.org/b/id/${edition.covers[0]}-L.jpg`
          : `https://covers.openlibrary.org/b/isbn/${cleanedIsbn}-L.jpg`
      };
    }

    throw new Error("No book found.");
  }

  async function addBook(isbnFromScanner = null) {
    const cleanedIsbn = cleanIsbn(isbnFromScanner || isbn).slice(0, 13);

    if (!cleanedIsbn) return;

    if (books.some((book) => book.isbn === cleanedIsbn)) {
      setMessage("You already added this book.");
      return;
    }

    try {
      setMessage("Looking up book...");
      const foundBook = await lookupBook(cleanedIsbn);

      const { data, error } = await supabase
        .from("books")
        .insert({
          user_id: user.id,
          isbn: foundBook.isbn,
          title: foundBook.title,
          authors: foundBook.authors,
          publisher: foundBook.publisher,
          published_date: foundBook.publishedDate,
          pages: foundBook.pages,
          binding: foundBook.binding,
          cover: foundBook.cover,
          rating: 0,
          spice: 0,
          review: ""
        })
        .select()
        .single();

      if (error) throw error;

      const savedBook = {
        id: data.id,
        isbn: data.isbn,
        title: data.title,
        authors: data.authors,
        publisher: data.publisher,
        publishedDate: data.published_date,
        pages: data.pages,
        binding: data.binding,
        cover: data.cover,
        rating: data.rating || 0,
        spice: data.spice || 0,
        review: data.review || "",
        dateAdded: data.date_added
      };

      setBooks([savedBook, ...books]);
      setSelectedBook(savedBook);
      setIsbn("");
      setMessage("Book added!");
    } catch (err) {
      setMessage(err.message || `No book found for ISBN: ${cleanedIsbn}`);
    }
  }

  async function saveReview() {
    if (!selectedBook) return;

    const { data, error } = await supabase
      .from("books")
      .update({
        rating: editRating,
        spice: editSpice,
        review: editReview
      })
      .eq("id", selectedBook.id)
      .select()
      .single();

    if (error) {
      setMessage(error.message);
      return;
    }

    const updatedBook = {
      ...selectedBook,
      rating: data.rating,
      spice: data.spice,
      review: data.review
    };

    setBooks(
      books.map((book) => (book.id === selectedBook.id ? updatedBook : book))
    );

    setSelectedBook(updatedBook);
    setMessage("Review saved!");
  }

  async function deleteBook(bookId) {
    const { error } = await supabase.from("books").delete().eq("id", bookId);

    if (error) {
      setMessage(error.message);
      return;
    }

    setBooks(books.filter((book) => book.id !== bookId));
    setSelectedBook(null);
    setMessage("Book removed from shelf.");
  }

  const shelves = makeShelves(getSortedBooks());

  if (!user) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <h1 style={styles.title}>Sara’s Bookshelf 📚</h1>
          <p style={styles.subtitle}>Log in to view your private shelf.</p>

          <form onSubmit={login} style={styles.controls}>
            <input
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Email"
              type="email"
              style={styles.input}
            />

            <input
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              type="password"
              style={styles.input}
            />

            <button type="submit" style={styles.button}>
              Log In
            </button>
          </form>

          {message && <p style={styles.message}>{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <div style={styles.topBar}>
        <div>
          <h1 style={styles.title}>Sara’s Bookshelf 📚</h1>
          <p style={styles.subtitle}>{books.length} books saved</p>
        </div>

        <button onClick={logout} style={styles.logoutButton}>
          Log Out
        </button>
      </div>

      <section style={styles.controls}>
        <input
          value={isbn}
          onChange={(e) => setIsbn(e.target.value)}
          placeholder="Enter ISBN"
          style={styles.input}
        />

        <button onClick={() => addBook()} style={styles.button}>
          Add Book
        </button>

        <button
          onClick={() => setScannerOn(!scannerOn)}
          style={styles.scanButton}
        >
          {scannerOn ? "Close Scanner" : "Scan Barcode"}
        </button>
      </section>

      {scannerOn && (
        <div style={styles.scannerBox}>
          <div id="reader"></div>
        </div>
      )}

      {message && <p style={styles.message}>{message}</p>}

      {selectedBook && (
        <section style={styles.detailCard}>
          <div style={styles.infoColumn}>
            <div style={styles.detailHeader}>
              <h2 style={styles.detailTitle}>{selectedBook.title}</h2>
              <button
                onClick={() => setSelectedBook(null)}
                style={styles.closeButton}
              >
                ✕
              </button>
            </div>

            <div style={styles.bookInfoLayout}>
              {selectedBook.cover && (
                <img
                  src={selectedBook.cover}
                  alt={selectedBook.title}
                  style={styles.cover}
                />
              )}

              <div>
                <p style={styles.detailText}>{selectedBook.authors}</p>
                <p style={styles.detailMuted}>{selectedBook.publisher}</p>
                <p style={styles.detailMuted}>{selectedBook.publishedDate}</p>
                {selectedBook.pages && (
                  <p style={styles.detailMuted}>{selectedBook.pages} pages</p>
                )}
                <p style={styles.detailMuted}>Binding: {selectedBook.binding}</p>
                <p style={styles.detailMuted}>ISBN: {selectedBook.isbn}</p>
              </div>
            </div>

            <button
              onClick={() => deleteBook(selectedBook.id)}
              style={styles.deleteButton}
            >
              Remove from Shelf
            </button>
          </div>

          <div style={styles.ratingColumn}>
            <h3 style={styles.ratingTitle}>Your Review</h3>

            <label style={styles.label}>Star Rating</label>
            <div style={styles.emojiRow}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  onClick={() => setEditRating(value)}
                  style={styles.emojiButton}
                >
                  {value <= editRating ? "⭐" : "☆"}
                </button>
              ))}
            </div>

            <label style={styles.label}>Spice Rating</label>
            <div style={styles.emojiRow}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  onClick={() => setEditSpice(value)}
                  style={{
                    ...styles.emojiButton,
                    ...(value <= editSpice
                      ? styles.selectedPepper
                      : styles.emptyPepper)
                  }}
                >
                  🌶️
                </button>
              ))}
            </div>

            <label style={styles.label}>Review</label>
            <textarea
              value={editReview}
              onChange={(e) => setEditReview(e.target.value)}
              placeholder="Write your review..."
              style={styles.textarea}
            />

            <button onClick={saveReview} style={styles.saveReviewButton}>
              Save Review
            </button>
          </div>
        </section>
      )}

      <section style={styles.bookcase}>
        <div style={styles.sortBar}>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={styles.select}
          >
            <option value="dateAdded">Date Added</option>
            <option value="title">Title</option>
            <option value="author">Author</option>
          </select>
        </div>

        {shelves.map((shelf, index) => (
          <div key={index} style={styles.shelfBlock}>
            <div style={styles.booksRow}>
              {shelf.map((book) => (
                <button
                  key={book.id}
                  onClick={() => setSelectedBook(book)}
                  style={{
                    ...styles.spine,
                    height: `${getBookHeight(book)}px`,
                    width: `${getBookWidth(book)}px`
                  }}
                >
                  {book.cover && (
                    <img src={book.cover} alt="" style={styles.spineCover} />
                  )}
                  <div style={styles.spineShade}></div>
                  <span style={styles.spineText}>{book.title}</span>
                </button>
              ))}
            </div>
            <div style={styles.woodShelf}></div>
          </div>
        ))}
      </section>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    padding: 20,
    background: "radial-gradient(circle at top, #5b3418, #111827 70%)",
    color: "white",
    fontFamily: "system-ui, sans-serif"
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16
  },
  loginCard: {
    maxWidth: 620
  },
  title: {
    fontSize: 34,
    marginBottom: 4
  },
  subtitle: {
    color: "#d1d5db",
    marginTop: 0
  },
  controls: {
    display: "grid",
    gap: 10,
    maxWidth: 620,
    padding: 14,
    borderRadius: 18,
    background: "rgba(17,24,39,0.65)"
  },
  input: {
    padding: 13,
    borderRadius: 12,
    border: "1px solid #999",
    fontSize: 16
  },
  button: {
    padding: 13,
    borderRadius: 12,
    background: "#7c3aed",
    color: "white",
    border: 0,
    fontWeight: "bold",
    cursor: "pointer"
  },
  scanButton: {
    padding: 13,
    borderRadius: 12,
    background: "#059669",
    color: "white",
    border: 0,
    fontWeight: "bold",
    cursor: "pointer"
  },
  logoutButton: {
    padding: "10px 14px",
    borderRadius: 12,
    background: "#374151",
    color: "white",
    border: 0,
    fontWeight: "bold",
    cursor: "pointer"
  },
  scannerBox: {
    background: "white",
    padding: 12,
    marginTop: 12,
    borderRadius: 12
  },
  message: {
    color: "#fbbf24",
    fontWeight: "bold"
  },
  detailCard: {
    marginTop: 24,
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 18,
    background: "rgba(31,41,55,0.95)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: 18,
    padding: 16,
    maxWidth: 980
  },
  infoColumn: {
    paddingRight: 10,
    borderRight: "1px solid rgba(255,255,255,0.12)"
  },
  ratingColumn: {
    display: "grid",
    gap: 8,
    alignContent: "start",
    minWidth: 0,
    width: "100%"
  },
  detailHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12
  },
  detailTitle: {
    margin: "0 0 12px"
  },
  bookInfoLayout: {
    display: "grid",
    gridTemplateColumns: "120px 1fr",
    gap: 14
  },
  cover: {
    width: 120,
    borderRadius: 10
  },
  detailText: {
    margin: "4px 0",
    color: "#f3f4f6",
    fontWeight: "bold"
  },
  detailMuted: {
    margin: "4px 0",
    color: "#d1d5db"
  },
  ratingTitle: {
    margin: "0 0 6px"
  },
  label: {
    color: "#d1d5db",
    fontSize: 14,
    fontWeight: "bold",
    marginTop: 4
  },
  emojiRow: {
    display: "flex",
    gap: 8,
    marginBottom: 8,
    flexWrap: "wrap"
  },
  emojiButton: {
    fontSize: 28,
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: 2,
    width: 36,
    height: 36,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    lineHeight: 1
  },
  selectedPepper: {
    opacity: 1,
    filter: "none"
  },
  emptyPepper: {
    opacity: 0.28,
    filter: "grayscale(100%)"
  },
  textarea: {
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
    minHeight: 120,
    padding: 10,
    borderRadius: 10,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "#111827",
    color: "white",
    resize: "vertical",
    fontFamily: "system-ui, sans-serif"
  },
  saveReviewButton: {
    padding: 10,
    borderRadius: 10,
    background: "#7c3aed",
    color: "white",
    border: 0,
    fontWeight: "bold",
    cursor: "pointer"
  },
  closeButton: {
    background: "#374151",
    color: "white",
    border: 0,
    borderRadius: 8,
    padding: "6px 9px",
    cursor: "pointer"
  },
  deleteButton: {
    marginTop: 14,
    padding: 10,
    borderRadius: 10,
    background: "#dc2626",
    color: "white",
    border: 0,
    fontWeight: "bold",
    cursor: "pointer"
  },
  bookcase: {
    marginTop: 28
  },
  sortBar: {
    display: "flex",
    justifyContent: "flex-end",
    marginBottom: 14
  },
  select: {
    padding: "10px 14px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,.18)",
    fontSize: 15,
    background: "#1f2937",
    color: "white",
    fontWeight: "600",
    cursor: "pointer"
  },
  shelfBlock: {
    background: "#3f2a1d",
    borderRadius: "18px 18px 10px 10px",
    padding: "20px 14px 0",
    marginBottom: 24
  },
  booksRow: {
    display: "flex",
    gap: 5,
    alignItems: "flex-end",
    minHeight: 230
  },
  spine: {
    position: "relative",
    overflow: "hidden",
    borderRadius: "7px 7px 2px 2px",
    border: "1px solid rgba(255,255,255,.28)",
    padding: 0,
    background: "#111827",
    cursor: "pointer"
  },
  spineCover: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover"
  },
  spineShade: {
    position: "absolute",
    inset: 0,
    background:
      "linear-gradient(90deg, rgba(0,0,0,.65), rgba(255,255,255,.10), rgba(0,0,0,.75))"
  },
  spineText: {
    position: "relative",
    zIndex: 2,
    writingMode: "vertical-rl",
    transform: "rotate(180deg)",
    fontSize: 11,
    fontWeight: "900",
    textShadow: "1px 1px 4px black",
    padding: "8px 0"
  },
  woodShelf: {
    height: 26,
    margin: "0 -14px",
    background: "linear-gradient(180deg, #9a5a2f, #5b3418)"
  }
};