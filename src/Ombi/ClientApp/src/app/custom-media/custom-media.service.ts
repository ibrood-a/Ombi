import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { firstValueFrom, Observable } from "rxjs";
import { StorageDialogComponent } from "./storage-dialog.component";

export interface IStorageItem {
  mediaType: "movie" | "tv";
  id: number;
  externalId?: number;
  title: string;
  sizeBytes: number;
  dateAdded: string;
  lastWatched: string;
  watchCount: number;
  score: number;
}

export interface IStorageStatus {
  usedBytes: number;
  limitBytes: number;
  pct: number;
  warnPct: number;
  urgentPct: number;
  blockPct: number;
  items: IStorageItem[];
}

export interface IFranchiseItem {
  id: number;
  title: string;
  year: number;
  poster: string;
  inLibrary: boolean;
  rating?: number;
  popularity?: number;
}

export interface IFranchiseResult {
  movies: IFranchiseItem[];
  shows: IFranchiseItem[];
}

export interface IAutoDeleteEntry {
  mediaType: "movie" | "tv";
  externalId: string;
  title: string;
  mode?: "date" | "watched";
  daysAfterWatch?: number;
  deleteAt?: string;
}

export interface IDownloadProgress {
  mediaType: "movie" | "tv";
  queueId?: number;
  externalId: number;
  downloadId?: string;
  title: string;
  releaseTitle: string;
  progressPct: number;
  sizeBytes: number;
  sizeLeftBytes: number;
  timeleft: string;
  status: string;
  dlSpeedBytes?: number;
  numSeeds?: number;
  torrentState?: string;
}

export interface IExclusionItem {
  mediaType: "movie" | "tv";
  id: number;
  externalId: number;
  title: string;
  year: number;
}

export interface ILibraryItem {
  mediaType: "movie" | "tv";
  externalId: number;
  arrId: number;
  title: string;
  year: number;
  poster: string;
  sizeBytes: number;
  hasFile: boolean;
  epProgress?: string;
  dateAdded: string;
  source: "watchlist" | "manual";
  requestedBy: string;
}

export interface ICustomGroup {
  id?: string;
  name: string;
  genreId?: string;
  query?: string;
  minYear?: number | null;
  maxYear?: number | null;
}

@Injectable({ providedIn: "root" })
export class CustomMediaService {
  public autoDeleteDays = "";
  public autoDeleteCustomDate = "";

  constructor(private http: HttpClient) {}

  getStorage(): Observable<IStorageStatus> {
    return this.http.get<IStorageStatus>("/api/v1/custom/storage");
  }

  deleteStorageItem(mediaType: string, id: number): Observable<IStorageStatus> {
    return this.http.post<IStorageStatus>("/api/v1/custom/storage/delete", { mediaType, id });
  }

  getFranchise(name: string): Observable<IFranchiseResult> {
    return this.http.get<IFranchiseResult>("/api/v1/custom/franchise", { params: { name } });
  }

  getSaga(franchise: string, saga: string): Observable<IFranchiseResult> {
    return this.http.get<IFranchiseResult>("/api/v1/custom/saga", { params: { franchise, saga } });
  }

  getGenre(id: string, minYear?: number | null, maxYear?: number | null): Observable<IFranchiseResult> {
    const params: any = { id };
    if (minYear) params.minYear = String(minYear);
    if (maxYear) params.maxYear = String(maxYear);
    return this.http.get<IFranchiseResult>("/api/v1/custom/genre", { params });
  }

  getGroups(): Observable<ICustomGroup[]> {
    return this.http.get<ICustomGroup[]>("/api/v1/custom/groups");
  }

  saveGroup(grp: ICustomGroup): Observable<ICustomGroup[]> {
    return this.http.post<ICustomGroup[]>("/api/v1/custom/groups", grp);
  }

  deleteGroup(id: string): Observable<ICustomGroup[]> {
    return this.http.delete<ICustomGroup[]>("/api/v1/custom/groups", { params: { id } });
  }

  syncPlexCollection(collectionName: string, titles: string[]): Observable<{ ok: boolean; collectionName: string; matchedCount: number }> {
    return this.http.post<{ ok: boolean; collectionName: string; matchedCount: number }>("/api/v1/custom/plex-collection", { collectionName, titles });
  }

  getDownloads(): Observable<IDownloadProgress[]> {
    return this.http.get<IDownloadProgress[]>("/api/v1/custom/downloads");
  }

  setDownloadPriority(hash: string, action: "top" | "up" | "down" | "bottom"): Observable<any> {
    return this.http.post("/api/v1/custom/downloads/priority", { hash, action });
  }

  cancelDownload(mediaType: "movie" | "tv", queueId: number): Observable<any> {
    return this.http.post("/api/v1/custom/downloads/cancel", { mediaType, queueId });
  }

  swapDownload(mediaType: "movie" | "tv", queueId: number): Observable<any> {
    return this.http.post("/api/v1/custom/downloads/swap", { mediaType, queueId });
  }

  getTrailer(mediaType: "movie" | "tv", id: number): Observable<{ key: string; name: string }> {
    return this.http.get<{ key: string; name: string }>("/api/v1/custom/trailer", { params: { mediaType, id: String(id) } });
  }

  syncWatchlist(): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>("/api/v1/custom/watchlist/sync", {});
  }

  getExclusions(): Observable<IExclusionItem[]> {
    return this.http.get<IExclusionItem[]>("/api/v1/custom/exclusions");
  }

  deleteExclusion(mediaType: "movie" | "tv", id: number): Observable<any> {
    return this.http.delete("/api/v1/custom/exclusions", { params: { mediaType, id: String(id) } });
  }

  bulkDeleteStorage(items: { mediaType: string; id: number }[]): Observable<IStorageStatus> {
    return this.http.post<IStorageStatus>("/api/v1/custom/storage/bulk-delete", items);
  }

  getLibrary(): Observable<ILibraryItem[]> {
    return this.http.get<ILibraryItem[]>("/api/v1/custom/library");
  }

  getAutoDelete(): Observable<IAutoDeleteEntry[]> {
    return this.http.get<IAutoDeleteEntry[]>("/api/v1/custom/autodelete");
  }

  saveAutoDelete(entry: IAutoDeleteEntry): Observable<any> {
    return this.http.post("/api/v1/custom/autodelete", entry);
  }

  cancelAutoDelete(mediaType: string, externalId: string): Observable<any> {
    return this.http.delete("/api/v1/custom/autodelete", { params: { mediaType, externalId } });
  }

  buildAutoDeletePayload(mediaType: "movie" | "tv", externalId: string | number, title: string): IAutoDeleteEntry | null {
    if (!this.autoDeleteDays) return null;
    if (this.autoDeleteDays.startsWith("watched:")) {
      const days = parseInt(this.autoDeleteDays.split(":")[1], 10);
      if (!days || days <= 0) return null;
      return { mediaType, externalId: String(externalId), title, mode: "watched", daysAfterWatch: days, deleteAt: "" };
    }
    let deleteAt: string | null = null;
    if (this.autoDeleteDays === "custom") {
      deleteAt = this.autoDeleteCustomDate || null;
    } else {
      const days = parseInt(this.autoDeleteDays, 10);
      if (days > 0) {
        const d = new Date();
        d.setDate(d.getDate() + days);
        deleteAt = d.toISOString().slice(0, 10);
      }
    }
    if (!deleteAt) return null;
    return { mediaType, externalId: String(externalId), title, mode: "date", daysAfterWatch: 0, deleteAt };
  }

  async canProceedWithStorage(dialog: MatDialog): Promise<boolean> {
    try {
      const st = await firstValueFrom(this.getStorage());
      if (st.pct >= st.blockPct) {
        await firstValueFrom(
          dialog.open(StorageDialogComponent, { width: "900px", data: { status: st, allowContinue: false }, panelClass: "modal-panel" }).afterClosed()
        );
        return false;
      }
      if (st.pct >= st.warnPct) {
        const cont = await firstValueFrom(
          dialog.open(StorageDialogComponent, { width: "900px", data: { status: st, allowContinue: true }, panelClass: "modal-panel" }).afterClosed()
        );
        return !!cont;
      }
    } catch {}
    return true;
  }

  async savePendingAutoDelete(mediaType: "movie" | "tv", externalId: string | number, title: string): Promise<void> {
    const payload = this.buildAutoDeletePayload(mediaType, externalId, title);
    if (!payload) return;
    try {
      await firstValueFrom(this.saveAutoDelete(payload));
    } catch {}
  }

  async quickExtendAutoDelete(mediaType: "movie" | "tv", externalId: string | number, title: string, addDays: number): Promise<IAutoDeleteEntry | null> {
    try {
      const list = await firstValueFrom(this.getAutoDelete());
      const cur = (list || []).find(x => x.mediaType === mediaType && x.externalId === String(externalId));
      const base = cur?.deleteAt ? new Date(cur.deleteAt) : new Date();
      if (isNaN(base.getTime())) base.setTime(Date.now());
      base.setDate(base.getDate() + addDays);
      const entry: IAutoDeleteEntry = {
        mediaType,
        externalId: String(externalId),
        title,
        mode: "date",
        daysAfterWatch: 0,
        deleteAt: base.toISOString().slice(0, 10)
      };
      await firstValueFrom(this.saveAutoDelete(entry));
      return entry;
    } catch {
      return null;
    }
  }
}
