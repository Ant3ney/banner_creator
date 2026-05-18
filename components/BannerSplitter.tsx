"use client";

import { ChangeEvent, PointerEvent, useEffect, useMemo, useRef, useState } from "react";

const PAGE_WIDTH = 3300;
const PAGE_HEIGHT = 2550;
const DEFAULT_GRID_COLUMNS = 8;
const DEFAULT_GRID_ROWS = 6;
const MAX_GRID_COLUMNS = 20;
const MAX_GRID_ROWS = 20;

const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

type Cell = {
  column: number;
  row: number;
};

type Selection = {
  start: Cell;
  end: Cell;
};

type NormalizedSelection = {
  minColumn: number;
  maxColumn: number;
  minRow: number;
  maxRow: number;
  columns: number;
  rows: number;
};

type GeneratedPage = {
  label: string;
  fileName: string;
  url: string;
  kind: "front" | "back";
};

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Could not export the PNG file."));
      }
    }, "image/png");
  });
}

function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();

    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The selected image could not be loaded."));
    image.src = url;
  });
}

function normalizeSelection(selection: Selection): NormalizedSelection {
  const minColumn = Math.min(selection.start.column, selection.end.column);
  const maxColumn = Math.max(selection.start.column, selection.end.column);
  const minRow = Math.min(selection.start.row, selection.end.row);
  const maxRow = Math.max(selection.start.row, selection.end.row);

  return {
    minColumn,
    maxColumn,
    minRow,
    maxRow,
    columns: maxColumn - minColumn + 1,
    rows: maxRow - minRow + 1,
  };
}

function cellName(relativeColumn: number, relativeRow: number) {
  return `R${relativeRow + 1}-C${relativeColumn + 1}`;
}

function clampGridValue(value: number, min: number, max: number) {
  if (Number.isNaN(value)) {
    return min;
  }

  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function BannerSplitter() {
  const [fileName, setFileName] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [generatedPages, setGeneratedPages] = useState<GeneratedPage[]>([]);
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [gridColumns, setGridColumns] = useState(DEFAULT_GRID_COLUMNS);
  const [gridRows, setGridRows] = useState(DEFAULT_GRID_ROWS);
  const [selection, setSelection] = useState<Selection>({
    start: { column: 0, row: 0 },
    end: { column: 2, row: 0 },
  });
  const [isSelecting, setIsSelecting] = useState(false);
  const [includeBackCoordinates, setIncludeBackCoordinates] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const selectedArea = useMemo(() => normalizeSelection(selection), [selection]);
  const selectedPageCount = selectedArea.columns * selectedArea.rows;
  const frontPages = generatedPages.filter((page) => page.kind === "front");
  const backPages = generatedPages.filter((page) => page.kind === "back");

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      generatedPages.forEach((page) => URL.revokeObjectURL(page.url));
    };
  }, [generatedPages]);

  function clearGeneratedPages() {
    generatedPages.forEach((page) => URL.revokeObjectURL(page.url));
    setGeneratedPages([]);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];

    setError("");
    clearGeneratedPages();

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
    }

    if (!selectedFile) {
      setFileName("");
      return;
    }

    if (!ACCEPTED_IMAGE_TYPES.includes(selectedFile.type)) {
      setFileName("");
      setError("Choose a PNG, JPG, JPEG, or WebP image.");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setFileName(selectedFile.name);
    setPreviewUrl(URL.createObjectURL(selectedFile));
  }

  function handleGridChange(nextColumns: number, nextRows: number) {
    const columns = clampGridValue(nextColumns, 1, MAX_GRID_COLUMNS);
    const rows = clampGridValue(nextRows, 1, MAX_GRID_ROWS);

    setError("");
    clearGeneratedPages();
    setGridColumns(columns);
    setGridRows(rows);
    setSelection((currentSelection) => ({
      start: {
        column: Math.min(currentSelection.start.column, columns - 1),
        row: Math.min(currentSelection.start.row, rows - 1),
      },
      end: {
        column: Math.min(currentSelection.end.column, columns - 1),
        row: Math.min(currentSelection.end.row, rows - 1),
      },
    }));
  }

  function beginSelection(cell: Cell, event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    setError("");
    clearGeneratedPages();
    setIsSelecting(true);
    setSelection({ start: cell, end: cell });
  }

  function extendSelection(cell: Cell) {
    if (!isSelecting) {
      return;
    }

    setSelection((currentSelection) => ({
      ...currentSelection,
      end: cell,
    }));
  }

  function finishSelection() {
    setIsSelecting(false);
  }

  function handleGridPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!isSelecting || !gridRef.current) {
      return;
    }

    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLButtonElement>("[data-grid-cell='true']");

    if (!target || !gridRef.current.contains(target)) {
      return;
    }

    extendSelection({
      column: Number(target.dataset.column),
      row: Number(target.dataset.row),
    });
  }

  function drawCoordinateBack(
    context: CanvasRenderingContext2D,
    relativeColumn: number,
    relativeRow: number,
    totalColumns: number,
    totalRows: number,
  ) {
    const coordinate = cellName(relativeColumn, relativeRow);

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    context.strokeStyle = "#d4d4d8";
    context.lineWidth = 18;
    context.strokeRect(90, 90, PAGE_WIDTH - 180, PAGE_HEIGHT - 180);

    context.fillStyle = "#18181b";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "700 420px Arial, Helvetica, sans-serif";
    context.fillText(coordinate, PAGE_WIDTH / 2, PAGE_HEIGHT / 2 - 80);

    context.font = "600 120px Arial, Helvetica, sans-serif";
    context.fillText(
      `Row ${relativeRow + 1} of ${totalRows}  |  Column ${relativeColumn + 1} of ${totalColumns}`,
      PAGE_WIDTH / 2,
      PAGE_HEIGHT / 2 + 320,
    );
  }

  async function handleGenerate() {
    if (!previewUrl) {
      setError("Choose an image before generating PNGs.");
      return;
    }

    setIsGenerating(true);
    setError("");
    clearGeneratedPages();

    try {
      const image = await loadImageFromUrl(previewUrl);
      const selectionForGeneration = normalizeSelection(selection);
      const bannerWidth = PAGE_WIDTH * selectionForGeneration.columns;
      const bannerHeight = PAGE_HEIGHT * selectionForGeneration.rows;
      const scale = Math.min(bannerWidth / image.naturalWidth, bannerHeight / image.naturalHeight);
      const resizedWidth = image.naturalWidth * scale;
      const resizedHeight = image.naturalHeight * scale;
      const imageX = (bannerWidth - resizedWidth) / 2;
      const imageY = (bannerHeight - resizedHeight) / 2;
      const pages: GeneratedPage[] = [];

      for (let row = 0; row < selectionForGeneration.rows; row += 1) {
        for (let column = 0; column < selectionForGeneration.columns; column += 1) {
          const pageCanvas = document.createElement("canvas");
          const pageContext = pageCanvas.getContext("2d");

          if (!pageContext) {
            throw new Error("Canvas is not supported in this browser.");
          }

          pageCanvas.width = PAGE_WIDTH;
          pageCanvas.height = PAGE_HEIGHT;
          pageContext.fillStyle = "#ffffff";
          pageContext.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
          pageContext.imageSmoothingEnabled = true;
          pageContext.imageSmoothingQuality = "high";
          pageContext.drawImage(
            image,
            imageX - column * PAGE_WIDTH,
            imageY - row * PAGE_HEIGHT,
            resizedWidth,
            resizedHeight,
          );

          const coordinate = cellName(column, row);
          const blob = await canvasToBlob(pageCanvas);

          pages.push({
            kind: "front",
            label: `Front ${coordinate}`,
            fileName: `banner_front_${coordinate.toLowerCase()}.png`,
            url: URL.createObjectURL(blob),
          });

          if (includeBackCoordinates) {
            const backCanvas = document.createElement("canvas");
            const backContext = backCanvas.getContext("2d");

            if (!backContext) {
              throw new Error("Canvas is not supported in this browser.");
            }

            backCanvas.width = PAGE_WIDTH;
            backCanvas.height = PAGE_HEIGHT;
            drawCoordinateBack(
              backContext,
              column,
              row,
              selectionForGeneration.columns,
              selectionForGeneration.rows,
            );

            const backBlob = await canvasToBlob(backCanvas);

            pages.push({
              kind: "back",
              label: `Back ${coordinate}`,
              fileName: `banner_back_${coordinate.toLowerCase()}.png`,
              url: URL.createObjectURL(backBlob),
            });
          }
        }
      }

      setGeneratedPages(pages);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Something went wrong while generating the PNG files.";

      setError(message);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <section className="w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-3xl font-semibold text-zinc-950 sm:text-4xl">
          Banner Splitter
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-600 sm:text-base">
          Upload an image, drag across the page grid, and export a print-ready banner in any
          selected column by row size.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
              <div>
                <label htmlFor="banner-upload" className="block text-sm font-medium text-zinc-900">
                  Banner image
                </label>
                <input
                  ref={fileInputRef}
                  id="banner-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="mt-3 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 file:mr-4 file:rounded-md file:border-0 file:bg-zinc-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-zinc-700"
                />
              </div>

              <label className="flex items-center gap-3 rounded-md border border-zinc-200 px-3 py-3 text-sm font-medium text-zinc-900">
                <input
                  type="checkbox"
                  checked={includeBackCoordinates}
                  onChange={(event) => {
                    clearGeneratedPages();
                    setIncludeBackCoordinates(event.target.checked);
                  }}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                Print coordinates on backs
              </label>
            </div>

            <div className="mt-4 min-h-6 text-sm">
              {fileName ? (
                <p className="break-all text-zinc-700">Selected: {fileName}</p>
              ) : (
                <p className="text-zinc-500">No image selected.</p>
              )}
            </div>

            {error ? (
              <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : null}

            <div className="mt-5 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
              {previewUrl ? (
                // Object URLs are generated in the browser, so a regular img element is the
                // most direct preview path here.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Selected banner preview"
                  className="max-h-[360px] w-full object-contain"
                />
              ) : (
                <div className="flex min-h-48 items-center justify-center px-6 text-center text-sm text-zinc-500">
                  Upload an image to preview it here.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-base font-semibold text-zinc-950">Page grid</h2>
                <p className="mt-1 text-sm leading-6 text-zinc-600">
                  Drag from any cell to select the print area. The selected rectangle becomes the
                  final banner size.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:w-72">
                <label className="text-sm font-medium text-zinc-900">
                  Columns
                  <input
                    type="number"
                    min={1}
                    max={MAX_GRID_COLUMNS}
                    value={gridColumns}
                    onChange={(event) => handleGridChange(Number(event.target.value), gridRows)}
                    className="mt-1 h-10 w-full rounded-md border border-zinc-300 px-3 text-sm"
                  />
                </label>
                <label className="text-sm font-medium text-zinc-900">
                  Rows
                  <input
                    type="number"
                    min={1}
                    max={MAX_GRID_ROWS}
                    value={gridRows}
                    onChange={(event) => handleGridChange(gridColumns, Number(event.target.value))}
                    className="mt-1 h-10 w-full rounded-md border border-zinc-300 px-3 text-sm"
                  />
                </label>
              </div>
            </div>

            <div
              ref={gridRef}
              className="mt-5 grid touch-none select-none gap-1 rounded-lg bg-zinc-100 p-2"
              style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(34px, 1fr))` }}
              onPointerMove={handleGridPointerMove}
              onPointerUp={finishSelection}
              onPointerCancel={finishSelection}
              onPointerLeave={finishSelection}
              role="grid"
              aria-label="Selectable banner page grid"
            >
              {Array.from({ length: gridRows }).map((_, row) =>
                Array.from({ length: gridColumns }).map((__, column) => {
                  const selected =
                    column >= selectedArea.minColumn &&
                    column <= selectedArea.maxColumn &&
                    row >= selectedArea.minRow &&
                    row <= selectedArea.maxRow;
                  const label = cellName(column - selectedArea.minColumn, row - selectedArea.minRow);

                  return (
                    <button
                      key={`${row}-${column}`}
                      type="button"
                      data-grid-cell="true"
                      data-column={column}
                      data-row={row}
                      role="gridcell"
                      aria-selected={selected}
                      onPointerDown={(event) => beginSelection({ column, row }, event)}
                      onPointerEnter={() => extendSelection({ column, row })}
                      className={[
                        "flex aspect-[1.294/1] min-h-9 items-center justify-center rounded border text-[11px] font-semibold transition",
                        selected
                          ? "border-zinc-950 bg-zinc-950 text-white"
                          : "border-zinc-300 bg-white text-zinc-500 hover:border-zinc-500 hover:bg-zinc-50",
                      ].join(" ")}
                    >
                      {selected ? label : ""}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
        </div>

        <aside className="rounded-lg border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="rounded-md bg-zinc-50 p-4">
            <h2 className="text-sm font-semibold text-zinc-950">Selection</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-zinc-500">Banner size</dt>
                <dd className="mt-1 font-semibold text-zinc-950">
                  {selectedArea.columns} x {selectedArea.rows}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Front pages</dt>
                <dd className="mt-1 font-semibold text-zinc-950">{selectedPageCount}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Pixel size</dt>
                <dd className="mt-1 font-semibold text-zinc-950">
                  {PAGE_WIDTH * selectedArea.columns} x {PAGE_HEIGHT * selectedArea.rows}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Exports</dt>
                <dd className="mt-1 font-semibold text-zinc-950">
                  {selectedPageCount * (includeBackCoordinates ? 2 : 1)}
                </dd>
              </div>
            </dl>
          </div>

          <button
            type="button"
            disabled={!previewUrl || isGenerating}
            onClick={handleGenerate}
            className="mt-5 flex h-12 w-full items-center justify-center rounded-md bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500"
          >
            {isGenerating ? "Generating..." : `Generate ${selectedPageCount} front PNGs`}
          </button>

          <div className="mt-6">
            <h2 className="text-sm font-semibold text-zinc-950">Downloads</h2>
            {generatedPages.length > 0 ? (
              <div className="mt-3 grid max-h-[440px] gap-3 overflow-auto pr-1">
                {frontPages.length > 0 ? (
                  <p className="text-xs font-semibold uppercase text-zinc-500">
                    Fronts
                  </p>
                ) : null}
                {frontPages.map((page) => (
                  <a
                    key={page.fileName}
                    href={page.url}
                    download={page.fileName}
                    className="flex min-h-10 items-center justify-center rounded-md border border-zinc-300 px-3 text-center text-sm font-medium text-zinc-950 transition hover:border-zinc-950 hover:bg-zinc-50"
                  >
                    {page.label}
                  </a>
                ))}

                {backPages.length > 0 ? (
                  <p className="pt-2 text-xs font-semibold uppercase text-zinc-500">
                    Coordinate backs
                  </p>
                ) : null}
                {backPages.map((page) => (
                  <a
                    key={page.fileName}
                    href={page.url}
                    download={page.fileName}
                    className="flex min-h-10 items-center justify-center rounded-md border border-zinc-300 px-3 text-center text-sm font-medium text-zinc-950 transition hover:border-zinc-950 hover:bg-zinc-50"
                  >
                    {page.label}
                  </a>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-6 text-zinc-500">
                Generate the files to show PNG downloads for the selected grid area.
              </p>
            )}
          </div>

          <div className="mt-8 border-t border-zinc-200 pt-5">
            <h2 className="text-sm font-semibold text-zinc-950">Printing</h2>
            <p className="mt-3 text-sm leading-6 text-zinc-600">
              Print each PNG in landscape orientation at 100% scale / actual size. Coordinate backs
              are separate PNGs so they can be printed on the reverse side when duplexing.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
