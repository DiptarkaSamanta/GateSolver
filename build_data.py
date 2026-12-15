import json
import os
import re
import pymupdf
from PIL import Image, ImageChops

PAPERS = [
    {
        "id": "2021cs",
        "year": 2021,
        "set": "CS",
        "title": "GATE 2021 — CS (Scanned Paper)",
        "institute": "IIT Bombay",
        "q_pdf": "Question papers/2021cs.pdf",
        "k_pdf": "Answer Keys/2021cs_key.pdf",
        "scanned": True,
    },
    {
        "id": "2022cs",
        "year": 2022,
        "set": "CS",
        "title": "GATE 2022 — CS",
        "institute": "IIT Kharagpur",
        "q_pdf": "Question papers/2022cs.pdf",
        "k_pdf": "Answer Keys/2022cs_key.pdf",
    },
    {
        "id": "2023cs",
        "year": 2023,
        "set": "CS",
        "title": "GATE 2023 — CS",
        "institute": "IIT Kanpur",
        "q_pdf": "Question papers/2023cs.pdf",
        "k_pdf": "Answer Keys/2023CSAnskey.pdf",
    },
    {
        "id": "2024CS1",
        "year": 2024,
        "set": "CS-1",
        "title": "GATE 2024 — CS Set 1",
        "institute": "IISc Bengaluru",
        "q_pdf": "Question papers/2024CS1.pdf",
        "k_pdf": "Answer Keys/2024CS1FinalAnswerKey.pdf",
    },
    {
        "id": "2024CS2",
        "year": 2024,
        "set": "CS-2",
        "title": "GATE 2024 — CS Set 2",
        "institute": "IISc Bengaluru",
        "q_pdf": "Question papers/2024CS2.pdf",
        "k_pdf": "Answer Keys/2024CS2FinalAnswerKey.pdf",
    },
    {
        "id": "2025CS1",
        "year": 2025,
        "set": "CS-1",
        "title": "GATE 2025 — CS Set 1",
        "institute": "IIT Roorkee",
        "q_pdf": "Question papers/2025CS1.pdf",
        "k_pdf": "Answer Keys/2025CS1_Keys.pdf",
    },
    {
        "id": "2025CS2",
        "year": 2025,
        "set": "CS-2",
        "title": "GATE 2025 — CS Set 2",
        "institute": "IIT Roorkee",
        "q_pdf": "Question papers/2025CS2.pdf",
        "k_pdf": "Answer Keys/2025CS2_Keys.pdf",
    },
    {
        "id": "2026CS1",
        "year": 2026,
        "set": "CS-1",
        "title": "GATE 2026 — CS Set 1",
        "institute": "IIT Guwahati",
        "q_pdf": "Question papers/2026CS1.pdf",
        "k_pdf": "Answer Keys/2026CS1_Keys.pdf",
    },
    {
        "id": "2026CS2",
        "year": 2026,
        "set": "CS-2",
        "title": "GATE 2026 — CS Set 2",
        "institute": "IIT Guwahati",
        "q_pdf": "Question papers/2026CS2.pdf",
        "k_pdf": "Answer Keys/2026CS2_Keys.pdf",
    },
]

TOPIC_KEYWORDS = [
    ("Algorithms", ["algorithm", "time complexity", "asymptotic", "quicksort", "mergesort", "heapsort", "dijkstra", "bellman", "kruskal", "prim", "dynamic programming", "greedy", "np-complete", "np-hard", "recurrence", "big-o", "theta(", "omega(", "binary search", "bfs", "dfs", "topological", "shortest path", "minimum spanning tree"]),
    ("Data Structures", ["binary tree", "bst", "binary search tree", "avl", "heap", "stack", "queue", "linked list", "hash table", "hashing", "b-tree", "b+ tree", "trie", "adjacency", "inorder", "preorder", "postorder"]),
    ("Operating Systems", ["process", "thread", "semaphore", "mutex", "deadlock", "paging", "page fault", "virtual memory", "tlb", "cpu scheduling", "round robin", "sjf", "fork(", "context switch", "thrashing", "disk scheduling", "inode", "file system"]),
    ("DBMS", ["relational", "sql", "bcnf", "3nf", "2nf", "functional dependency", "normalization", "transaction", "serializability", "conflict serializable", "acid", "deadlock", "b+ tree", "join", "tuple", "candidate key", "primary key", "foreign key", "er diagram"]),
    ("Computer Networks", ["tcp", "udp", "ip address", "ipv4", "subnet", "cidr", "routing", "osi", "mac address", "csma", "ethernet", "arp", "dns", "http", "sliding window", "stop-and-wait", "go-back-n", "crc", "congestion", "throughput", "bandwidth", "rtt"]),
    ("TOC & Compilers", ["finite automata", "dfa", "nfa", "regular expression", "context-free", "cfg", "pda", "turing machine", "undecidable", "decidable", "chomsky", "lr(0)", "slr", "lalr", "ll(1)", "first(", "follow(", "lexical", "parser", "syntax tree", "three-address", "control flow graph"]),
    ("Digital Logic", ["boolean", "karnaugh", "k-map", "flip-flop", "mux", "multiplexer", "decoder", "adder", "twos complement", "2's complement", "ieee 754", "floating point", "logic gate", "nand", "nor", "xor", "sequential circuit", "combinational", "minterm"]),
    ("COA", ["cache", "pipeline", "hazards", "instruction", "alu", "register", "addressing mode", "risc", "cisc", "hit ratio", "miss penalty", "direct mapped", "set associative", "bus", "interrupt", "dma", "clock cycle", "cpi"]),
    ("Discrete Math & Linear Algebra", ["eigenvalue", "eigenvector", "matrix", "determinant", "rank", "vector space", "group", "abelian", "poset", "lattice", "equivalence relation", "bijection", "permutation", "combination", "probability", "bayes", "variance", "expected value", "graph", "chromatic", "planar", "propositional", "predicate", "quantifier", "pigeonhole"]),
    ("Programming & C", ["c program", "printf", "pointer", "malloc", "recursion", "static int", "array", "struct", "sizeof", "output of the following"]),
]


def classify_topic(section, text):
    if section == "GA":
        return "General Aptitude"
    low = text.lower()
    best_topic = "Core CS"
    best_score = 0
    for topic, kws in TOPIC_KEYWORDS:
        score = sum(1 for kw in kws if kw in low)
        if score > best_score:
            best_score = score
            best_topic = topic
    return best_topic


def parse_answer_key(pdf_path):
    doc = pymupdf.open(pdf_path)
    tokens = []
    for page in doc:
        for line in page.get_text("text").splitlines():
            s = line.strip()
            if not s:
                continue
            # Handle lines like "1 MCQ" -> split into "1" and "MCQ"
            m = re.fullmatch(r"(\d+)\s+(MCQ|MSQ|NAT)", s)
            if m:
                tokens.append(m.group(1))
                tokens.append(m.group(2))
            else:
                tokens.append(s)

    keys = {}
    i = 0
    while i < len(tokens):
        if re.fullmatch(r"\d{1,2}", tokens[i]):
            qno = int(tokens[i])
            if 1 <= qno <= 65 and i + 5 < len(tokens):
                session = tokens[i + 1]
                qtype = tokens[i + 2]
                section = tokens[i + 3]
                key_val = tokens[i + 4]
                marks = tokens[i + 5]
                if qtype in ("MCQ", "MSQ", "NAT") and re.fullmatch(r"[12]", marks):
                    if qtype == "MSQ":
                        key_val = ";".join(p.strip() for p in re.split(r"[;,]", key_val) if p.strip())
                    keys[qno] = {
                        "type": qtype,
                        "section": section,
                        "key": key_val,
                        "marks": int(marks),
                    }
                    i += 6
                    continue
        i += 1
    return keys


def trim_whitespace(img, padding=14):
    bg = Image.new(img.mode, img.size, (255, 255, 255))
    diff = ImageChops.difference(img, bg)
    bbox = diff.getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - padding)
    y0 = max(0, y0 - padding)
    x1 = min(img.width, x1 + padding)
    y1 = min(img.height, y1 + padding)
    return img.crop((x0, y0, x1, y1))


def render_clip(page, y0, y1, zoom=2.0):
    rect = pymupdf.Rect(35, y0, page.rect.width - 35, y1)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=rect, alpha=False)
    return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)


def extract_scanned_paper(paper):
    doc = pymupdf.open(paper["q_pdf"])
    kdoc = pymupdf.open(paper["k_pdf"])
    out_dir = os.path.join("assets", "questions", paper["id"])
    os.makedirs(out_dir, exist_ok=True)

    key_images = []
    for ki, kpage in enumerate(kdoc):
        pix = kpage.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6), alpha=False)
        im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        im = trim_whitespace(im, padding=12)
        k_rel = f"assets/questions/{paper['id']}/key_{ki + 1}.png"
        im.save(k_rel, optimize=True)
        key_images.append(k_rel)

    questions = []
    q_idx = 0
    for pno, page in enumerate(doc):
        pix = page.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6), alpha=False)
        im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        bg = Image.new(im.mode, im.size, (255, 255, 255))
        if not ImageChops.difference(im, bg).getbbox():
            continue
        im = trim_whitespace(im, padding=14)
        if im.height < 250:
            continue
        q_idx += 1
        img_rel = f"assets/questions/{paper['id']}/page_{q_idx}.png"
        im.save(img_rel, optimize=True)
        questions.append({
            "no": q_idx,
            "type": "PAGE",
            "section": "CS",
            "marks": 1,
            "answer": "See Official Key Sheet Below",
            "answerImages": key_images,
            "topic": "Scanned Paper",
            "image": img_rel,
            "text": f"GATE {paper['year']} CS Question Paper Page {q_idx}",
        })

    print(f"Extracted {len(questions)} scanned pages for {paper['id']} (key sheets: {len(key_images)})")
    return {
        "id": paper["id"],
        "year": paper["year"],
        "set": paper["set"],
        "title": paper["title"],
        "institute": paper["institute"],
        "pdfPath": paper["q_pdf"],
        "keyPdfPath": paper["k_pdf"],
        "questions": questions,
    }


def extract_paper(paper):
    if paper.get("scanned"):
        return extract_scanned_paper(paper)

    doc = pymupdf.open(paper["q_pdf"])
    keys = parse_answer_key(paper["k_pdf"])

    q_anchors = {}
    section_banners = []
    header_y = 62

    def page_footer_y(page):
        return page.rect.height - 82 if page.rect.height < 810 else 772

    for pno, page in enumerate(doc):
        blocks = page.get_text("blocks")
        for b in blocks:
            txt = b[4].strip()
            m = re.match(r"^Q\.\s*(\d+)\b(?!\s*[–-])", txt)
            if m:
                qno = int(m.group(1))
                if 1 <= qno <= 65 and qno not in q_anchors:
                    q_anchors[qno] = (pno, b[1])
            elif re.match(r"^(General Aptitude|Q\.\d+\s*[–-]\s*Q\.\d+)", txt):
                section_banners.append((pno, b[1]))

    out_dir = os.path.join("assets", "questions", paper["id"])
    os.makedirs(out_dir, exist_ok=True)

    questions = []
    for qno in range(1, 66):
        if qno not in q_anchors:
            print(f"WARNING: Missing Q.{qno} in {paper['id']}")
            continue

        start_p, start_y = q_anchors[qno]
        if qno + 1 in q_anchors:
            end_p, end_y = q_anchors[qno + 1]
        else:
            end_p, end_y = len(doc) - 1, page_footer_y(doc[-1])

        for bp, by in section_banners:
            if bp == end_p and (bp > start_p or by > start_y + 10) and by < end_y:
                end_y = by - 6

        imgs = []
        text_parts = []

        if start_p == end_p:
            fy = page_footer_y(doc[start_p])
            y0 = max(header_y, start_y - 6)
            y1 = min(fy, end_y - 6)
            if y1 > y0 + 10:
                imgs.append(render_clip(doc[start_p], y0, y1))
                text_parts.append(doc[start_p].get_text("text", clip=pymupdf.Rect(0, y0, doc[start_p].rect.width, y1)))
        else:
            fy_start = page_footer_y(doc[start_p])
            y0 = max(header_y, start_y - 6)
            if fy_start > y0 + 10:
                imgs.append(render_clip(doc[start_p], y0, fy_start))
                text_parts.append(doc[start_p].get_text("text", clip=pymupdf.Rect(0, y0, doc[start_p].rect.width, fy_start)))
            for mid_p in range(start_p + 1, end_p):
                fy_mid = page_footer_y(doc[mid_p])
                imgs.append(render_clip(doc[mid_p], header_y, fy_mid))
                text_parts.append(doc[mid_p].get_text("text", clip=pymupdf.Rect(0, header_y, doc[mid_p].rect.width, fy_mid)))
            fy_end = page_footer_y(doc[end_p])
            if end_y - header_y > 16:
                y_end_clip = min(fy_end, end_y - 6)
                imgs.append(render_clip(doc[end_p], header_y, y_end_clip))
                text_parts.append(doc[end_p].get_text("text", clip=pymupdf.Rect(0, header_y, doc[end_p].rect.width, y_end_clip)))

        trimmed_segs = [trim_whitespace(im, padding=8) for im in imgs]
        non_empty = []
        for im in trimmed_segs:
            bg = Image.new(im.mode, im.size, (255, 255, 255))
            if ImageChops.difference(im, bg).getbbox():
                non_empty.append(im)

        if len(non_empty) == 1:
            final_img = trim_whitespace(non_empty[0], padding=14)
        elif len(non_empty) > 1:
            max_w = max(im.width for im in non_empty)
            total_h = sum(im.height for im in non_empty) + 12 * (len(non_empty) - 1)
            canvas = Image.new("RGB", (max_w, total_h), (255, 255, 255))
            cur_y = 0
            for im in non_empty:
                canvas.paste(im, (0, cur_y))
                cur_y += im.height + 12
            final_img = trim_whitespace(canvas, padding=14)
        else:
            final_img = imgs[0]

        img_rel = f"assets/questions/{paper['id']}/q{qno}.png"
        final_img.save(img_rel, optimize=True)

        raw_text = re.sub(r"\s+", " ", " ".join(text_parts)).strip()
        kinfo = keys.get(qno, {"type": "MCQ", "section": "CS", "key": "N/A", "marks": 1})
        topic = classify_topic(kinfo["section"], raw_text)

        questions.append({
            "no": qno,
            "type": kinfo["type"],
            "section": kinfo["section"],
            "marks": kinfo["marks"],
            "answer": kinfo["key"],
            "topic": topic,
            "image": img_rel,
            "text": raw_text[:1200],
        })

    print(f"Extracted {len(questions)} questions for {paper['id']} (keys: {len(keys)})")
    return {
        "id": paper["id"],
        "year": paper["year"],
        "set": paper["set"],
        "title": paper["title"],
        "institute": paper["institute"],
        "pdfPath": paper["q_pdf"],
        "keyPdfPath": paper["k_pdf"],
        "questions": questions,
    }


def main():
    os.makedirs("data", exist_ok=True)
    all_papers = [extract_paper(p) for p in PAPERS]
    with open("data/papers.js", "w", encoding="utf-8") as f:
        f.write("window.GATE_DATA = ")
        json.dump({"papers": all_papers}, f, ensure_ascii=False)
        f.write(";\n")
    print("Wrote data/papers.js successfully.")


if __name__ == "__main__":
    main()
