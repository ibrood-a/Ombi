using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Xml.Linq;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Win32;
using Ombi.Attributes;

namespace Ombi.Controllers.V1
{
    [Authorize]
    [ApiV1]
    [Produces("application/json")]
    [Route("api/v1/custom")]
    [ApiController]
    public class CustomMediaController : ControllerBase
    {
        private static readonly string DataDir = @"C:\ProgramData\MediaAutomation";
        private static readonly string AutoDeletePath = Path.Combine(DataDir, "autodelete.json");
        private static readonly string StorageConfigPath = Path.Combine(DataDir, "storage-config.json");
        private static readonly string CustomGroupsPath = Path.Combine(DataDir, "custom-groups.json");
        private const string TmdbApiKey = "b8eabaf5608b88d0298aa189dd90bf00";
        private static readonly object FileLock = new object();
        private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };

        private class FranchiseRule
        {
            public string[] MovieQueries { get; set; }
            public string[] ShowQueries { get; set; }
            public int[] CollectionIds { get; set; }
            public Regex MovieTitleRx { get; set; }
            public Regex ShowTitleRx { get; set; }
        }

        private static readonly Dictionary<string, FranchiseRule> FranchiseRules = new Dictionary<string, FranchiseRule>(StringComparer.OrdinalIgnoreCase)
        {
            {
                "star wars", new FranchiseRule {
                    MovieQueries = new[] { "Star Wars", "The Empire Strikes Back", "Return of the Jedi", "Rogue One", "Solo: A Star Wars Story", "The Mandalorian and Grogu" },
                    ShowQueries = new[] { "Star Wars", "The Mandalorian", "Andor", "Ahsoka", "Obi-Wan Kenobi", "The Book of Boba Fett", "The Acolyte", "Skeleton Crew" },
                    CollectionIds = new[] { 10 },
                    MovieTitleRx = new Regex(@"^(Star Wars($|: (Episode|The |Starfighter))|The Empire Strikes Back|Return of the Jedi|Rogue One: A Star Wars Story|Solo: A Star Wars Story|The Mandalorian and Grogu)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^(Star Wars|The Mandalorian|Andor|Ahsoka|Obi-Wan Kenobi|The Book of Boba Fett|The Acolyte|Skeleton Crew|Tales of the (Jedi|Empire))$", RegexOptions.IgnoreCase)
                }
            },
            {
                "marvel", new FranchiseRule {
                    MovieQueries = new[] { "Avengers", "Iron Man", "Captain America", "Thor", "Spider-Man", "Guardians of the Galaxy", "Black Panther", "Doctor Strange", "Ant-Man", "Deadpool", "Captain Marvel", "Shang-Chi", "Eternals", "Black Widow", "Venom", "X-Men" },
                    ShowQueries = new[] { "Loki", "WandaVision", "The Falcon and the Winter Soldier", "Hawkeye", "Moon Knight", "Ms. Marvel", "She-Hulk", "Secret Invasion", "Agatha All Along", "Daredevil", "Agents of S.H.I.E.L.D.", "What If...?", "X-Men '97" },
                    CollectionIds = new[] { 86311, 131292, 131295, 131296, 531241, 284433, 529892, 618529, 422834, 448150, 623911, 558216, 748, 556, 125574 },
                    MovieTitleRx = new Regex(@"^(The )?(Avengers|Iron Man|Captain America|Thor|Guardians of the Galaxy|Black Panther|Doctor Strange|Ant-Man|Deadpool|Captain Marvel|Shang-Chi|Eternals|Black Widow|Spider-Man|Venom|X-Men|The Marvels|Thunderbolts)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^(Loki|WandaVision|The Falcon and the Winter Soldier|Hawkeye|Moon Knight|Ms\. Marvel|She-Hulk: Attorney at Law|Secret Invasion|Agatha All Along|Daredevil(: Born Again)?|Marvel's .+|Agents of S\.H\.I\.E\.L\.D\.|What If\.\.\.\?|X-Men '97)$", RegexOptions.IgnoreCase)
                }
            },
            {
                "dc", new FranchiseRule {
                    MovieQueries = new[] { "Batman", "The Dark Knight", "Superman", "Man of Steel", "Justice League", "Wonder Woman", "Aquaman", "The Flash", "Suicide Squad", "Joker", "Shazam!", "Black Adam", "Blue Beetle" },
                    ShowQueries = new[] { "Peacemaker", "The Penguin", "Arrow", "The Flash", "Supergirl", "Superman & Lois", "Titans", "Doom Patrol", "Gotham", "Smallville" },
                    CollectionIds = new[] { 263, 120794, 209131, 8537, 468552, 573693, 531242, 724848, 987041 },
                    MovieTitleRx = new Regex(@"^(The )?(Batman|Dark Knight|Superman|Man of Steel|Justice League|Wonder Woman|Aquaman|The Flash|Suicide Squad|The Suicide Squad|Joker|Shazam!|Black Adam|Blue Beetle|Birds of Prey)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^(Peacemaker|The Penguin|Arrow|The Flash|Supergirl|Superman & Lois|Titans|Doom Patrol|Gotham|Smallville|Creature Commandos)$", RegexOptions.IgnoreCase)
                }
            },
            {
                "harry potter", new FranchiseRule {
                    MovieQueries = new[] { "Harry Potter", "Fantastic Beasts" },
                    ShowQueries = new[] { "Harry Potter" },
                    CollectionIds = new[] { 1241, 435259 },
                    MovieTitleRx = new Regex(@"^(Harry Potter|Fantastic Beasts)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^Harry Potter", RegexOptions.IgnoreCase)
                }
            },
            {
                "lord of the rings", new FranchiseRule {
                    MovieQueries = new[] { "The Lord of the Rings", "The Hobbit" },
                    ShowQueries = new[] { "The Lord of the Rings: The Rings of Power" },
                    CollectionIds = new[] { 119, 121938 },
                    MovieTitleRx = new Regex(@"^(The )?(Lord of the Rings|Hobbit)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^The Lord of the Rings", RegexOptions.IgnoreCase)
                }
            },
            {
                "star trek", new FranchiseRule {
                    MovieQueries = new[] { "Star Trek" },
                    ShowQueries = new[] { "Star Trek" },
                    CollectionIds = new[] { 151, 115570, 115575 },
                    MovieTitleRx = new Regex(@"^Star Trek", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^Star Trek", RegexOptions.IgnoreCase)
                }
            },
            {
                "jurassic", new FranchiseRule {
                    MovieQueries = new[] { "Jurassic Park", "Jurassic World" },
                    ShowQueries = new[] { "Jurassic World" },
                    CollectionIds = new[] { 328 },
                    MovieTitleRx = new Regex(@"^Jurassic (Park|World)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^Jurassic World", RegexOptions.IgnoreCase)
                }
            },
            {
                "fast & furious", new FranchiseRule {
                    MovieQueries = new[] { "Fast & Furious", "The Fast and the Furious", "Hobbs & Shaw" },
                    ShowQueries = new[] { "Fast & Furious Spy Racers" },
                    CollectionIds = new[] { 9485 },
                    MovieTitleRx = new Regex(@"^(The )?Fast.*Furious|2 Fast 2 Furious|Fast Five|Fast X|Hobbs & Shaw", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^Fast & Furious", RegexOptions.IgnoreCase)
                }
            },
            {
                "john wick", new FranchiseRule {
                    MovieQueries = new[] { "John Wick", "Ballerina" },
                    ShowQueries = new[] { "The Continental: From the World of John Wick" },
                    CollectionIds = new[] { 404609 },
                    MovieTitleRx = new Regex(@"^(John Wick|From the World of John Wick)", RegexOptions.IgnoreCase),
                    ShowTitleRx = new Regex(@"^The Continental", RegexOptions.IgnoreCase)
                }
            }
        };

        private static string ReadApiKey(string path)
        {
            try { return XDocument.Load(path).Root?.Element("ApiKey")?.Value?.Trim() ?? ""; }
            catch { return ""; }
        }

        private static string ReadPlexToken()
        {
            try
            {
                using var k = Registry.CurrentUser.OpenSubKey(@"Software\Plex, Inc.\Plex Media Server");
                return k?.GetValue("PlexOnlineToken")?.ToString() ?? "";
            }
            catch { return ""; }
        }

        private static async Task<string> HttpGetAsync(string url, string apiKey = null, bool acceptJson = false)
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            if (!string.IsNullOrEmpty(apiKey)) req.Headers.Add("X-Api-Key", apiKey);
            if (acceptJson) req.Headers.Add("Accept", "application/json");
            using var resp = await Http.SendAsync(req);
            resp.EnsureSuccessStatusCode();
            return await resp.Content.ReadAsStringAsync();
        }

        private static void EnsureDataFiles()
        {
            Directory.CreateDirectory(DataDir);
            if (!System.IO.File.Exists(AutoDeletePath)) System.IO.File.WriteAllText(AutoDeletePath, "[]");
            if (!System.IO.File.Exists(CustomGroupsPath)) System.IO.File.WriteAllText(CustomGroupsPath, "[]");
            if (!System.IO.File.Exists(StorageConfigPath))
                System.IO.File.WriteAllText(StorageConfigPath, "{\"limitGB\":2560,\"warnPct\":75,\"urgentPct\":95,\"blockPct\":100}");
        }

        [HttpGet("autodelete")]
        public IActionResult GetAutoDelete()
        {
            EnsureDataFiles();
            lock (FileLock)
            {
                return Content(System.IO.File.ReadAllText(AutoDeletePath), "application/json");
            }
        }

        public class AutoDeleteRequest
        {
            public string MediaType { get; set; }
            public string ExternalId { get; set; }
            public string Title { get; set; }
            public string DeleteAt { get; set; }
            public string Mode { get; set; }
            public int DaysAfterWatch { get; set; }
        }

        [Admin]
        [HttpPost("autodelete")]
        public IActionResult UpsertAutoDelete([FromBody] AutoDeleteRequest req)
        {
            if (req == null || string.IsNullOrWhiteSpace(req.ExternalId))
                return BadRequest(new { error = "Missing externalId" });
            var mode = string.IsNullOrWhiteSpace(req.Mode) ? "date" : req.Mode;
            if (mode == "date" && string.IsNullOrWhiteSpace(req.DeleteAt))
                return BadRequest(new { error = "Missing deleteAt" });

            EnsureDataFiles();
            var mediaType = string.IsNullOrWhiteSpace(req.MediaType) ? "movie" : req.MediaType;
            lock (FileLock)
            {
                var list = JsonSerializer.Deserialize<List<Dictionary<string, object>>>(System.IO.File.ReadAllText(AutoDeletePath))
                           ?? new List<Dictionary<string, object>>();
                list.RemoveAll(x =>
                    x.TryGetValue("mediaType", out var mt) && mt?.ToString() == mediaType &&
                    x.TryGetValue("externalId", out var eid) && eid?.ToString() == req.ExternalId);
                list.Add(new Dictionary<string, object>
                {
                    { "mediaType", mediaType },
                    { "externalId", req.ExternalId },
                    { "title", req.Title ?? "" },
                    { "mode", mode },
                    { "daysAfterWatch", req.DaysAfterWatch },
                    { "deleteAt", req.DeleteAt ?? "" },
                    { "createdAt", DateTime.UtcNow.ToString("o") }
                });
                System.IO.File.WriteAllText(AutoDeletePath, JsonSerializer.Serialize(list));
            }
            return Ok(new { ok = true });
        }

        [Admin]
        [HttpDelete("autodelete")]
        public IActionResult DeleteAutoDelete([FromQuery] string mediaType, [FromQuery] string externalId)
        {
            EnsureDataFiles();
            lock (FileLock)
            {
                var list = JsonSerializer.Deserialize<List<Dictionary<string, object>>>(System.IO.File.ReadAllText(AutoDeletePath))
                           ?? new List<Dictionary<string, object>>();
                list.RemoveAll(x =>
                    x.TryGetValue("mediaType", out var mt) && mt?.ToString() == (mediaType ?? "") &&
                    x.TryGetValue("externalId", out var eid) && eid?.ToString() == (externalId ?? ""));
                System.IO.File.WriteAllText(AutoDeletePath, JsonSerializer.Serialize(list));
            }
            return Ok(new { ok = true });
        }

        [HttpGet("franchise")]
        public async Task<IActionResult> GetFranchise([FromQuery] string name)
        {
            if (string.IsNullOrWhiteSpace(name)) return BadRequest(new { error = "Missing name" });
            name = name.Trim();

            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");

            FranchiseRules.TryGetValue(name, out var rule);
            var mQueries = rule != null ? rule.MovieQueries : new[] { name };
            var sQueries = rule != null ? rule.ShowQueries : new[] { name };
            var colSet = new HashSet<int>(rule?.CollectionIds ?? Array.Empty<int>());

            var moviesMap = new Dictionary<int, Dictionary<string, object>>();
            var showsMap = new Dictionary<int, Dictionary<string, object>>();

            foreach (var term in mQueries)
            {
                try
                {
                    var json = await HttpGetAsync("http://127.0.0.1:7878/api/v3/movie/lookup?term=" + Uri.EscapeDataString(term), radarrKey);
                    using var doc = JsonDocument.Parse(json);
                    foreach (var m in doc.RootElement.EnumerateArray())
                    {
                        if (!m.TryGetProperty("tmdbId", out var tEl)) continue;
                        var id = tEl.GetInt32();
                        var year = m.TryGetProperty("year", out var yEl) ? yEl.GetInt32() : 0;
                        var title = m.TryGetProperty("title", out var ttEl) ? ttEl.GetString() : "";
                        if (year <= 0 || string.IsNullOrEmpty(title)) continue;

                        int colId = 0;
                        if (m.TryGetProperty("collection", out var colEl) && colEl.ValueKind == JsonValueKind.Object &&
                            colEl.TryGetProperty("tmdbId", out var cidEl))
                            colId = cidEl.GetInt32();

                        var match = rule != null
                            ? (colSet.Contains(colId) || rule.MovieTitleRx.IsMatch(title))
                            : title.IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0;
                        if (!match || moviesMap.ContainsKey(id)) continue;

                        var poster = m.TryGetProperty("remotePoster", out var pEl) ? pEl.GetString() : "";
                        var inLib = m.TryGetProperty("id", out var idEl) && idEl.GetInt32() > 0;
                        double rating = 0;
                        if (m.TryGetProperty("ratings", out var rEl) && rEl.ValueKind == JsonValueKind.Object)
                        {
                            if (rEl.TryGetProperty("imdb", out var imEl) && imEl.TryGetProperty("value", out var imv)) rating = imv.GetDouble();
                            else if (rEl.TryGetProperty("tmdb", out var tmEl) && tmEl.TryGetProperty("value", out var tmv)) rating = tmv.GetDouble();
                        }
                        moviesMap[id] = new Dictionary<string, object> {
                            { "id", id }, { "title", title }, { "year", year }, { "poster", poster ?? "" }, { "inLibrary", inLib }, { "rating", Math.Round(rating, 1) }, { "popularity", 0.0 }
                        };
                    }
                }
                catch { }
            }

            foreach (var term in sQueries)
            {
                try
                {
                    var json = await HttpGetAsync("http://127.0.0.1:8989/api/v3/series/lookup?term=" + Uri.EscapeDataString(term), sonarrKey);
                    using var doc = JsonDocument.Parse(json);
                    foreach (var s in doc.RootElement.EnumerateArray())
                    {
                        if (!s.TryGetProperty("tvdbId", out var tEl)) continue;
                        var id = tEl.GetInt32();
                        var year = s.TryGetProperty("year", out var yEl) ? yEl.GetInt32() : 0;
                        var title = s.TryGetProperty("title", out var ttEl) ? ttEl.GetString() : "";
                        if (year <= 0 || string.IsNullOrEmpty(title)) continue;

                        var match = rule != null
                            ? rule.ShowTitleRx.IsMatch(title)
                            : title.IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0;
                        if (!match || showsMap.ContainsKey(id)) continue;

                        var poster = s.TryGetProperty("remotePoster", out var pEl) ? pEl.GetString() : "";
                        var inLib = s.TryGetProperty("id", out var idEl) && idEl.GetInt32() > 0;
                        double rating = 0;
                        if (s.TryGetProperty("ratings", out var rEl) && rEl.TryGetProperty("value", out var rv)) rating = rv.GetDouble();
                        showsMap[id] = new Dictionary<string, object> {
                            { "id", id }, { "title", title }, { "year", year }, { "poster", poster ?? "" }, { "inLibrary", inLib }, { "rating", Math.Round(rating, 1) }, { "popularity", 0.0 }
                        };
                    }
                }
                catch { }
            }

            var movies = moviesMap.Values.OrderBy(x => (int)x["year"]).ToList();
            var shows = showsMap.Values.OrderBy(x => (int)x["year"]).ToList();
            return Ok(new { movies, shows });
        }

        private async Task<(HashSet<int> movieIds, HashSet<int> showIds)> GetLibraryIdSetsAsync()
        {
            var mSet = new HashSet<int>();
            var sSet = new HashSet<int>();
            try
            {
                var mJson = await HttpGetAsync("http://127.0.0.1:7878/api/v3/movie", ReadApiKey(@"C:\ProgramData\Radarr\config.xml"));
                using var doc = JsonDocument.Parse(mJson);
                foreach (var m in doc.RootElement.EnumerateArray())
                    if (m.TryGetProperty("tmdbId", out var t) && m.TryGetProperty("hasFile", out var hf) && hf.GetBoolean())
                        mSet.Add(t.GetInt32());
            }
            catch { }
            try
            {
                var sJson = await HttpGetAsync("http://127.0.0.1:8989/api/v3/series", ReadApiKey(@"C:\ProgramData\Sonarr\config.xml"));
                using var doc = JsonDocument.Parse(sJson);
                foreach (var s in doc.RootElement.EnumerateArray())
                    if (s.TryGetProperty("tvdbId", out var t))
                        sSet.Add(t.GetInt32());
            }
            catch { }
            return (mSet, sSet);
        }

        private static Dictionary<string, object> MapTmdbItem(JsonElement el, bool isMovie, HashSet<int> libIds)
        {
            int id = el.GetProperty("id").GetInt32();
            string title = el.TryGetProperty(isMovie ? "title" : "name", out var tEl) ? tEl.GetString() ?? "" : "";
            string dateStr = el.TryGetProperty(isMovie ? "release_date" : "first_air_date", out var dEl) ? dEl.GetString() ?? "" : "";
            int year = dateStr.Length >= 4 && int.TryParse(dateStr.Substring(0, 4), out var y) ? y : 0;
            string posterPath = el.TryGetProperty("poster_path", out var pEl) ? pEl.GetString() ?? "" : "";
            string poster = string.IsNullOrEmpty(posterPath) ? "" : "https://image.tmdb.org/t/p/w300" + posterPath;
            double rating = el.TryGetProperty("vote_average", out var vEl) && vEl.ValueKind == JsonValueKind.Number ? Math.Round(vEl.GetDouble(), 1) : 0;
            double pop = el.TryGetProperty("popularity", out var popEl) && popEl.ValueKind == JsonValueKind.Number ? Math.Round(popEl.GetDouble(), 1) : 0;
            return new Dictionary<string, object>
            {
                { "id", id }, { "title", title }, { "year", year }, { "poster", poster },
                { "inLibrary", isMovie ? libIds.Contains(id) : false },
                { "rating", rating }, { "popularity", pop }
            };
        }

        [HttpGet("saga")]
        public async Task<IActionResult> GetSaga([FromQuery] string franchise, [FromQuery] string saga)
        {
            var (mLib, _) = await GetLibraryIdSetsAsync();
            var movies = new List<Dictionary<string, object>>();
            var shows = new List<Dictionary<string, object>>();
            string f = (franchise ?? "").Trim().ToLowerInvariant();
            string s = (saga ?? "").Trim().ToLowerInvariant();

            if (f == "marvel")
            {
                string kwUrl = $"https://api.themoviedb.org/3/discover/movie?api_key={TmdbApiKey}&with_keywords=180547&sort_by=release_date.asc";
                if (s == "avengers")
                {
                    var colJson = await HttpGetAsync($"https://api.themoviedb.org/3/collection/86311?api_key={TmdbApiKey}");
                    using var cDoc = JsonDocument.Parse(colJson);
                    foreach (var el in cDoc.RootElement.GetProperty("parts").EnumerateArray())
                        movies.Add(MapTmdbItem(el, true, mLib));
                }
                else if (s == "x-men")
                {
                    foreach (var cid in new[] { 748, 448150 })
                    {
                        var colJson = await HttpGetAsync($"https://api.themoviedb.org/3/collection/{cid}?api_key={TmdbApiKey}");
                        using var cDoc = JsonDocument.Parse(colJson);
                        foreach (var el in cDoc.RootElement.GetProperty("parts").EnumerateArray())
                            movies.Add(MapTmdbItem(el, true, mLib));
                    }
                }
                else if (s == "spider-man")
                {
                    foreach (var cid in new[] { 531241, 556, 125574, 558216 })
                    {
                        var colJson = await HttpGetAsync($"https://api.themoviedb.org/3/collection/{cid}?api_key={TmdbApiKey}");
                        using var cDoc = JsonDocument.Parse(colJson);
                        foreach (var el in cDoc.RootElement.GetProperty("parts").EnumerateArray())
                            movies.Add(MapTmdbItem(el, true, mLib));
                    }
                }
                else
                {
                    string extra = "";
                    if (s == "infinity saga") extra = "&primary_release_date.lte=2019-12-31";
                    else if (s == "multiverse saga") extra = "&primary_release_date.gte=2020-01-01";
                    for (int page = 1; page <= 2; page++)
                    {
                        var mJson = await HttpGetAsync($"{kwUrl}{extra}&page={page}");
                        using var doc = JsonDocument.Parse(mJson);
                        foreach (var el in doc.RootElement.GetProperty("results").EnumerateArray())
                            movies.Add(MapTmdbItem(el, true, mLib));
                    }
                }
                return Ok(new { movies = movies.OrderBy(x => (int)x["year"]).ToList(), shows });
            }

            if (f == "star wars")
            {
                var colJson = await HttpGetAsync($"https://api.themoviedb.org/3/collection/10?api_key={TmdbApiKey}");
                using var cDoc = JsonDocument.Parse(colJson);
                foreach (var el in cDoc.RootElement.GetProperty("parts").EnumerateArray())
                {
                    var item = MapTmdbItem(el, true, mLib);
                    int yr = (int)item["year"];
                    if (s == "original trilogy" && (yr < 1977 || yr > 1983)) continue;
                    if (s == "prequel trilogy" && (yr < 1999 || yr > 2005)) continue;
                    if (s == "sequel trilogy" && (yr < 2015 || yr > 2019)) continue;
                    movies.Add(item);
                }
                if (s == "a star wars story" || s == "all")
                {
                    foreach (var mid in new[] { 330459, 348350 })
                    {
                        try
                        {
                            var mJson = await HttpGetAsync($"https://api.themoviedb.org/3/movie/{mid}?api_key={TmdbApiKey}");
                            using var mDoc = JsonDocument.Parse(mJson);
                            movies.Add(MapTmdbItem(mDoc.RootElement, true, mLib));
                        }
                        catch { }
                    }
                }
                return Ok(new { movies = movies.OrderBy(x => (int)x["year"]).ToList(), shows });
            }

            if (f == "dc")
            {
                int[] cols = s == "dark knight" ? new[] { 263 }
                    : s == "dceu" ? new[] { 209131, 468552, 573693, 531242, 724848 }
                    : new[] { 263, 209131, 468552, 573693, 531242, 724848, 987041 };
                var seen = new HashSet<int>();
                foreach (var cid in cols)
                {
                    try
                    {
                        var colJson = await HttpGetAsync($"https://api.themoviedb.org/3/collection/{cid}?api_key={TmdbApiKey}");
                        using var cDoc = JsonDocument.Parse(colJson);
                        foreach (var el in cDoc.RootElement.GetProperty("parts").EnumerateArray())
                        {
                            var item = MapTmdbItem(el, true, mLib);
                            if (seen.Add((int)item["id"])) movies.Add(item);
                        }
                    }
                    catch { }
                }
                return Ok(new { movies = movies.OrderBy(x => (int)x["year"]).ToList(), shows });
            }

            return await GetFranchise(franchise);
        }

        [HttpGet("genre")]
        public async Task<IActionResult> GetByGenre([FromQuery] string id, [FromQuery] int? minYear, [FromQuery] int? maxYear)
        {
            var (mLib, _) = await GetLibraryIdSetsAsync();
            var movies = new List<Dictionary<string, object>>();
            var shows = new List<Dictionary<string, object>>();
            string dateFilterM = (minYear.HasValue ? $"&primary_release_date.gte={minYear}-01-01" : "") + (maxYear.HasValue ? $"&primary_release_date.lte={maxYear}-12-31" : "");
            string dateFilterT = (minYear.HasValue ? $"&first_air_date.gte={minYear}-01-01" : "") + (maxYear.HasValue ? $"&first_air_date.lte={maxYear}-12-31" : "");

            try
            {
                var mJson = await HttpGetAsync($"https://api.themoviedb.org/3/discover/movie?api_key={TmdbApiKey}&with_genres={Uri.EscapeDataString(id ?? "")}&sort_by=popularity.desc{dateFilterM}");
                using var doc = JsonDocument.Parse(mJson);
                foreach (var el in doc.RootElement.GetProperty("results").EnumerateArray())
                    movies.Add(MapTmdbItem(el, true, mLib));
            }
            catch { }

            try
            {
                var sJson = await HttpGetAsync($"https://api.themoviedb.org/3/discover/tv?api_key={TmdbApiKey}&with_genres={Uri.EscapeDataString(id ?? "")}&sort_by=popularity.desc{dateFilterT}");
                using var doc = JsonDocument.Parse(sJson);
                foreach (var el in doc.RootElement.GetProperty("results").EnumerateArray())
                    shows.Add(MapTmdbItem(el, false, mLib));
            }
            catch { }

            return Ok(new { movies, shows });
        }

        [HttpGet("groups")]
        public IActionResult GetCustomGroups()
        {
            EnsureDataFiles();
            lock (FileLock) return Content(System.IO.File.ReadAllText(CustomGroupsPath), "application/json");
        }

        public class CustomGroupModel
        {
            public string Id { get; set; }
            public string Name { get; set; }
            public string GenreId { get; set; }
            public string Query { get; set; }
            public int? MinYear { get; set; }
            public int? MaxYear { get; set; }
        }

        [Admin]
        [HttpPost("groups")]
        public IActionResult SaveCustomGroup([FromBody] CustomGroupModel grp)
        {
            if (grp == null || string.IsNullOrWhiteSpace(grp.Name)) return BadRequest(new { error = "Missing name" });
            EnsureDataFiles();
            if (string.IsNullOrWhiteSpace(grp.Id)) grp.Id = Guid.NewGuid().ToString("N").Substring(0, 8);
            lock (FileLock)
            {
                var list = JsonSerializer.Deserialize<List<CustomGroupModel>>(System.IO.File.ReadAllText(CustomGroupsPath)) ?? new List<CustomGroupModel>();
                list.RemoveAll(x => x.Id == grp.Id);
                list.Add(grp);
                System.IO.File.WriteAllText(CustomGroupsPath, JsonSerializer.Serialize(list));
                return Ok(list);
            }
        }

        [Admin]
        [HttpDelete("groups")]
        public IActionResult DeleteCustomGroup([FromQuery] string id)
        {
            EnsureDataFiles();
            lock (FileLock)
            {
                var list = JsonSerializer.Deserialize<List<CustomGroupModel>>(System.IO.File.ReadAllText(CustomGroupsPath)) ?? new List<CustomGroupModel>();
                list.RemoveAll(x => x.Id == id);
                System.IO.File.WriteAllText(CustomGroupsPath, JsonSerializer.Serialize(list));
                return Ok(list);
            }
        }

        public class PlexCollectionRequest
        {
            public string CollectionName { get; set; }
            public List<string> Titles { get; set; }
        }

        [Admin]
        [HttpPost("plex-collection")]
        public async Task<IActionResult> SyncPlexCollection([FromBody] PlexCollectionRequest req)
        {
            if (req == null || string.IsNullOrWhiteSpace(req.CollectionName) || req.Titles == null || req.Titles.Count == 0)
                return BadRequest(new { error = "Missing collectionName or titles" });

            var plexToken = ReadPlexToken();
            if (string.IsNullOrEmpty(plexToken)) return BadRequest(new { error = "Plex token not found" });

            var titleSet = new HashSet<string>(req.Titles.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()), StringComparer.OrdinalIgnoreCase);
            int matched = 0;

            foreach (var sec in new[] { 1, 2 })
            {
                try
                {
                    var pxJson = await HttpGetAsync($"http://127.0.0.1:32400/library/sections/{sec}/all?X-Plex-Token={Uri.EscapeDataString(plexToken)}", null, true);
                    using var pxDoc = JsonDocument.Parse(pxJson);
                    if (!pxDoc.RootElement.TryGetProperty("MediaContainer", out var mc) || !mc.TryGetProperty("Metadata", out var mdArr)) continue;
                    foreach (var md in mdArr.EnumerateArray())
                    {
                        var t = md.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                        var rk = md.TryGetProperty("ratingKey", out var rEl) ? rEl.GetString() : "";
                        if (string.IsNullOrEmpty(t) || string.IsNullOrEmpty(rk) || !titleSet.Contains(t)) continue;

                        var url = $"http://127.0.0.1:32400/library/sections/{sec}/all?type={sec}&id={Uri.EscapeDataString(rk)}&collection%5B0%5D.tag.tag={Uri.EscapeDataString(req.CollectionName.Trim())}&collection%5B0%5D.locked=1&X-Plex-Token={Uri.EscapeDataString(plexToken)}";
                        using var put = new HttpRequestMessage(HttpMethod.Put, url);
                        var resp = await Http.SendAsync(put);
                        if (resp.IsSuccessStatusCode) matched++;
                    }
                }
                catch { }
            }

            return Ok(new { ok = true, collectionName = req.CollectionName.Trim(), matchedCount = matched });
        }

        [Admin]
        [HttpGet("downloads")]
        public async Task<IActionResult> GetDownloads()
        {
            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");
            var list = new List<Dictionary<string, object>>();

            try
            {
                var rJson = await HttpGetAsync("http://127.0.0.1:7878/api/v3/queue?pageSize=100&includeMovie=true", radarrKey);
                using var rDoc = JsonDocument.Parse(rJson);
                if (rDoc.RootElement.TryGetProperty("records", out var recs))
                {
                    foreach (var rec in recs.EnumerateArray())
                    {
                        double size = rec.TryGetProperty("size", out var szEl) ? szEl.GetDouble() : 0;
                        double left = rec.TryGetProperty("sizeleft", out var slEl) ? slEl.GetDouble() : 0;
                        double pct = size > 0 ? Math.Round(((size - left) * 100.0) / size, 1) : 0;
                        int tmdbId = 0;
                        string itemTitle = rec.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                        if (rec.TryGetProperty("movie", out var mvEl) && mvEl.ValueKind == JsonValueKind.Object)
                        {
                            if (mvEl.TryGetProperty("tmdbId", out var tmEl)) tmdbId = tmEl.GetInt32();
                            if (mvEl.TryGetProperty("title", out var mtEl)) itemTitle = mtEl.GetString();
                        }
                        list.Add(new Dictionary<string, object>
                        {
                            { "mediaType", "movie" },
                            { "queueId", rec.TryGetProperty("id", out var qIdEl) ? qIdEl.GetInt32() : 0 },
                            { "externalId", tmdbId },
                            { "downloadId", rec.TryGetProperty("downloadId", out var dlEl) ? (dlEl.GetString() ?? "") : "" },
                            { "title", itemTitle ?? "" },
                            { "releaseTitle", rec.TryGetProperty("title", out var rtEl) ? rtEl.GetString() : "" },
                            { "progressPct", pct },
                            { "sizeBytes", (long)size },
                            { "sizeLeftBytes", (long)left },
                            { "timeleft", rec.TryGetProperty("timeleft", out var tlEl) ? (tlEl.GetString() ?? "") : "" },
                            { "status", rec.TryGetProperty("trackedDownloadState", out var stEl) ? (stEl.GetString() ?? "") : (rec.TryGetProperty("status", out var s2El) ? (s2El.GetString() ?? "") : "") }
                        });
                    }
                }
            }
            catch { }

            try
            {
                var sJson = await HttpGetAsync("http://127.0.0.1:8989/api/v3/queue?pageSize=100&includeSeries=true", sonarrKey);
                using var sDoc = JsonDocument.Parse(sJson);
                if (sDoc.RootElement.TryGetProperty("records", out var recs))
                {
                    foreach (var rec in recs.EnumerateArray())
                    {
                        double size = rec.TryGetProperty("size", out var szEl) ? szEl.GetDouble() : 0;
                        double left = rec.TryGetProperty("sizeleft", out var slEl) ? slEl.GetDouble() : 0;
                        double pct = size > 0 ? Math.Round(((size - left) * 100.0) / size, 1) : 0;
                        int tvdbId = 0;
                        string itemTitle = rec.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                        if (rec.TryGetProperty("series", out var srEl) && srEl.ValueKind == JsonValueKind.Object)
                        {
                            if (srEl.TryGetProperty("tvdbId", out var tvEl)) tvdbId = tvEl.GetInt32();
                            if (srEl.TryGetProperty("title", out var st2El)) itemTitle = st2El.GetString();
                        }
                        list.Add(new Dictionary<string, object>
                        {
                            { "mediaType", "tv" },
                            { "queueId", rec.TryGetProperty("id", out var qIdEl) ? qIdEl.GetInt32() : 0 },
                            { "externalId", tvdbId },
                            { "downloadId", rec.TryGetProperty("downloadId", out var dlEl) ? (dlEl.GetString() ?? "") : "" },
                            { "title", itemTitle ?? "" },
                            { "releaseTitle", rec.TryGetProperty("title", out var rtEl) ? rtEl.GetString() : "" },
                            { "progressPct", pct },
                            { "sizeBytes", (long)size },
                            { "sizeLeftBytes", (long)left },
                            { "timeleft", rec.TryGetProperty("timeleft", out var tlEl) ? (tlEl.GetString() ?? "") : "" },
                            { "status", rec.TryGetProperty("trackedDownloadState", out var stEl) ? (stEl.GetString() ?? "") : (rec.TryGetProperty("status", out var s2El) ? (s2El.GetString() ?? "") : "") }
                        });
                    }
                }
            }
            catch { }

            var qbMap = new Dictionary<string, (int prio, long dlspeed, int seeds, string state)>(StringComparer.OrdinalIgnoreCase);
            try
            {
                string qbUser = "admin", qbPass = "";
                using (var conn = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=C:\\ProgramData\\Sonarr\\sonarr.db;Mode=ReadOnly;"))
                {
                    conn.Open();
                    using var cmd = conn.CreateCommand();
                    cmd.CommandText = "SELECT Settings FROM DownloadClients WHERE Implementation='QBittorrent' LIMIT 1";
                    var json = cmd.ExecuteScalar()?.ToString();
                    if (!string.IsNullOrEmpty(json))
                    {
                        using var doc = JsonDocument.Parse(json);
                        if (doc.RootElement.TryGetProperty("username", out var u)) qbUser = u.GetString() ?? "admin";
                        if (doc.RootElement.TryGetProperty("password", out var p)) qbPass = p.GetString() ?? "";
                    }
                }
                var handler = new HttpClientHandler { CookieContainer = new System.Net.CookieContainer() };
                using var qb = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(5) };
                await qb.PostAsync("http://127.0.0.1:8080/api/v2/auth/login",
                    new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("username", qbUser), new KeyValuePair<string, string>("password", qbPass) }));
                var tJson = await qb.GetStringAsync("http://127.0.0.1:8080/api/v2/torrents/info");
                using var tDoc = JsonDocument.Parse(tJson);
                foreach (var t in tDoc.RootElement.EnumerateArray())
                {
                    var h = t.TryGetProperty("hash", out var hEl) ? hEl.GetString() : "";
                    var pr = t.TryGetProperty("priority", out var pEl) ? pEl.GetInt32() : 9999;
                    long spd = t.TryGetProperty("dlspeed", out var spEl) ? spEl.GetInt64() : 0;
                    int sds = t.TryGetProperty("num_seeds", out var sdEl) ? sdEl.GetInt32() : 0;
                    string st = t.TryGetProperty("state", out var stEl) ? (stEl.GetString() ?? "") : "";
                    if (!string.IsNullOrEmpty(h)) qbMap[h] = (pr <= 0 ? 9999 : pr, spd, sds, st);
                }
            }
            catch { }

            foreach (var item in list)
            {
                var h = item.TryGetValue("downloadId", out var dObj) ? dObj?.ToString() ?? "" : "";
                if (qbMap.TryGetValue(h, out var q))
                {
                    item["dlSpeedBytes"] = q.dlspeed;
                    item["numSeeds"] = q.seeds;
                    item["torrentState"] = q.state;
                    item["priority"] = q.prio;
                }
                else
                {
                    item["dlSpeedBytes"] = 0L;
                    item["numSeeds"] = -1;
                    item["torrentState"] = "";
                    item["priority"] = 9999;
                }
            }

            list = list.OrderBy(x => (int)x["priority"]).ToList();

            return Ok(list);
        }

        public class PriorityRequest
        {
            public string Hash { get; set; }
            public string Action { get; set; }
        }

        [Admin]
        [HttpPost("downloads/priority")]
        public async Task<IActionResult> SetDownloadPriority([FromBody] PriorityRequest req)
        {
            if (req == null || string.IsNullOrWhiteSpace(req.Hash) || string.IsNullOrWhiteSpace(req.Action))
                return BadRequest(new { error = "Missing hash or action" });

            var endpoint = req.Action.ToLowerInvariant() switch
            {
                "top" => "topPrio",
                "up" => "increasePrio",
                "down" => "decreasePrio",
                "bottom" => "bottomPrio",
                _ => null
            };
            if (endpoint == null) return BadRequest(new { error = "Invalid action" });

            string qbUser = "admin", qbPass = "";
            try
            {
                using var conn = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=C:\\ProgramData\\Sonarr\\sonarr.db;Mode=ReadOnly;");
                conn.Open();
                using var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT Settings FROM DownloadClients WHERE Implementation='QBittorrent' LIMIT 1";
                var json = cmd.ExecuteScalar()?.ToString();
                if (!string.IsNullOrEmpty(json))
                {
                    using var doc = JsonDocument.Parse(json);
                    if (doc.RootElement.TryGetProperty("username", out var u)) qbUser = u.GetString() ?? "admin";
                    if (doc.RootElement.TryGetProperty("password", out var p)) qbPass = p.GetString() ?? "";
                }
            }
            catch { }

            var handler = new HttpClientHandler { CookieContainer = new System.Net.CookieContainer() };
            using var qb = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) };
            await qb.PostAsync("http://127.0.0.1:8080/api/v2/auth/login",
                new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("username", qbUser), new KeyValuePair<string, string>("password", qbPass) }));
            var res = await qb.PostAsync($"http://127.0.0.1:8080/api/v2/torrents/{endpoint}",
                new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("hashes", req.Hash.Trim().ToLowerInvariant()) }));
            res.EnsureSuccessStatusCode();
            return Ok(new { ok = true });
        }

        public class CancelDownloadRequest
        {
            public string MediaType { get; set; }
            public int QueueId { get; set; }
        }

        [Admin]
        [HttpPost("downloads/cancel")]
        public async Task<IActionResult> CancelDownload([FromBody] CancelDownloadRequest req)
        {
            if (req == null || req.QueueId <= 0) return BadRequest(new { error = "Missing queueId" });
            var isMovie = req.MediaType == "movie";
            var url = isMovie
                ? $"http://127.0.0.1:7878/api/v3/queue/{req.QueueId}?removeFromClient=true&blocklist=false&skipRedownload=true"
                : $"http://127.0.0.1:8989/api/v3/queue/{req.QueueId}?removeFromClient=true&blocklist=false&skipRedownload=true";
            var key = ReadApiKey(isMovie ? @"C:\ProgramData\Radarr\config.xml" : @"C:\ProgramData\Sonarr\config.xml");
            using var del = new HttpRequestMessage(HttpMethod.Delete, url);
            del.Headers.Add("X-Api-Key", key);
            using var resp = await Http.SendAsync(del);
            resp.EnsureSuccessStatusCode();
            return Ok(new { ok = true });
        }

        [Admin]
        [HttpPost("downloads/swap")]
        public async Task<IActionResult> SwapDownload([FromBody] CancelDownloadRequest req)
        {
            if (req == null || req.QueueId <= 0) return BadRequest(new { error = "Missing queueId" });
            var isMovie = req.MediaType == "movie";
            var url = isMovie
                ? $"http://127.0.0.1:7878/api/v3/queue/{req.QueueId}?removeFromClient=true&blocklist=true&skipRedownload=false"
                : $"http://127.0.0.1:8989/api/v3/queue/{req.QueueId}?removeFromClient=true&blocklist=true&skipRedownload=false";
            var key = ReadApiKey(isMovie ? @"C:\ProgramData\Radarr\config.xml" : @"C:\ProgramData\Sonarr\config.xml");
            using var del = new HttpRequestMessage(HttpMethod.Delete, url);
            del.Headers.Add("X-Api-Key", key);
            using var resp = await Http.SendAsync(del);
            resp.EnsureSuccessStatusCode();
            return Ok(new { ok = true });
        }

        [HttpGet("trailer")]
        public async Task<IActionResult> GetTrailer([FromQuery] string mediaType, [FromQuery] int id)
        {
            if (id <= 0) return BadRequest(new { error = "Missing id" });
            var type = mediaType == "tv" ? "tv" : "movie";
            try
            {
                var json = await HttpGetAsync($"https://api.themoviedb.org/3/{type}/{id}/videos?api_key={TmdbApiKey}");
                using var doc = JsonDocument.Parse(json);
                string bestKey = "", bestName = "";
                if (doc.RootElement.TryGetProperty("results", out var res))
                {
                    foreach (var v in res.EnumerateArray())
                    {
                        var site = v.TryGetProperty("site", out var sEl) ? sEl.GetString() : "";
                        var vType = v.TryGetProperty("type", out var tEl) ? tEl.GetString() : "";
                        var key = v.TryGetProperty("key", out var kEl) ? kEl.GetString() : "";
                        var name = v.TryGetProperty("name", out var nEl) ? nEl.GetString() : "";
                        if (!string.Equals(site, "YouTube", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(key)) continue;
                        if (string.Equals(vType, "Trailer", StringComparison.OrdinalIgnoreCase))
                            return Ok(new { key, name });
                        if (string.IsNullOrEmpty(bestKey)) { bestKey = key; bestName = name ?? "Trailer"; }
                    }
                }
                return Ok(new { key = bestKey, name = bestName });
            }
            catch { return Ok(new { key = "", name = "" }); }
        }

        [Admin]
        [HttpPost("watchlist/sync")]
        public async Task<IActionResult> SyncWatchlist()
        {
            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");
            try
            {
                using var rReq = new HttpRequestMessage(HttpMethod.Post, "http://127.0.0.1:7878/api/v3/command");
                rReq.Headers.Add("X-Api-Key", radarrKey);
                rReq.Content = new StringContent("{\"name\":\"ImportListSync\"}", System.Text.Encoding.UTF8, "application/json");
                await Http.SendAsync(rReq);
            }
            catch { }
            try
            {
                using var sReq = new HttpRequestMessage(HttpMethod.Post, "http://127.0.0.1:8989/api/v3/command");
                sReq.Headers.Add("X-Api-Key", sonarrKey);
                sReq.Content = new StringContent("{\"name\":\"ImportListSync\"}", System.Text.Encoding.UTF8, "application/json");
                await Http.SendAsync(sReq);
            }
            catch { }
            return Ok(new { ok = true });
        }

        [Admin]
        [HttpGet("exclusions")]
        public async Task<IActionResult> GetExclusions()
        {
            var list = new List<Dictionary<string, object>>();
            try
            {
                var rJson = await HttpGetAsync("http://127.0.0.1:7878/api/v3/exclusions", ReadApiKey(@"C:\ProgramData\Radarr\config.xml"));
                using var doc = JsonDocument.Parse(rJson);
                foreach (var x in doc.RootElement.EnumerateArray())
                    list.Add(new Dictionary<string, object> {
                        { "mediaType", "movie" },
                        { "id", x.GetProperty("id").GetInt32() },
                        { "externalId", x.TryGetProperty("tmdbId", out var t) ? t.GetInt32() : 0 },
                        { "title", x.TryGetProperty("movieTitle", out var tt) ? (tt.GetString() ?? "") : "" },
                        { "year", x.TryGetProperty("movieYear", out var yr) ? yr.GetInt32() : 0 }
                    });
            }
            catch { }
            try
            {
                var sJson = await HttpGetAsync("http://127.0.0.1:8989/api/v3/importlistexclusion", ReadApiKey(@"C:\ProgramData\Sonarr\config.xml"));
                using var doc = JsonDocument.Parse(sJson);
                foreach (var x in doc.RootElement.EnumerateArray())
                    list.Add(new Dictionary<string, object> {
                        { "mediaType", "tv" },
                        { "id", x.GetProperty("id").GetInt32() },
                        { "externalId", x.TryGetProperty("tvdbId", out var t) ? t.GetInt32() : 0 },
                        { "title", x.TryGetProperty("title", out var tt) ? (tt.GetString() ?? "") : "" },
                        { "year", 0 }
                    });
            }
            catch { }
            return Ok(list);
        }

        [Admin]
        [HttpDelete("exclusions")]
        public async Task<IActionResult> DeleteExclusion([FromQuery] string mediaType, [FromQuery] int id)
        {
            if (id <= 0) return BadRequest(new { error = "Missing id" });
            var isMovie = mediaType == "movie";
            var url = isMovie ? $"http://127.0.0.1:7878/api/v3/exclusions/{id}" : $"http://127.0.0.1:8989/api/v3/importlistexclusion/{id}";
            var key = ReadApiKey(isMovie ? @"C:\ProgramData\Radarr\config.xml" : @"C:\ProgramData\Sonarr\config.xml");
            using var del = new HttpRequestMessage(HttpMethod.Delete, url);
            del.Headers.Add("X-Api-Key", key);
            using var resp = await Http.SendAsync(del);
            resp.EnsureSuccessStatusCode();
            return Ok(new { ok = true });
        }

        public static async Task<string> CheckStorageBlockedAsync()
        {
            // Fail open: a missing/malformed storage-config.json or an unreachable Radarr/Sonarr
            // must not turn every movie/TV request into a 500.
            try
            {
                var st = await ComputeStorageStatusAsync(false);
                double pct = (double)st["pct"];
                double blockPct = (double)st["blockPct"];
                if (pct >= blockPct)
                    return $"Storage limit reached ({pct}%). Remove old media before requesting.";
            }
            catch
            {
                // intentionally ignored; see comment above
            }
            return null;
        }

        [Admin]
        [HttpGet("storage")]
        public async Task<IActionResult> GetStorage()
        {
            return Ok(await ComputeStorageStatusAsync(true));
        }

        [Admin]
        [HttpGet("library")]
        public async Task<IActionResult> GetLibrary()
        {
            var usersMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            var movieSourceMap = new Dictionary<int, (string source, string user)>();
            var tvSourceMap = new Dictionary<int, (string source, string user)>();
            var watchlistTmdb = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            try
            {
                using var conn = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=C:\\ProgramData\\Ombi\\data\\Ombi.db;Mode=ReadOnly;");
                conn.Open();
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = "SELECT Id, UserName FROM AspNetUsers";
                    using var rdr = cmd.ExecuteReader();
                    while (rdr.Read())
                        if (!rdr.IsDBNull(0) && !rdr.IsDBNull(1))
                            usersMap[rdr.GetString(0)] = rdr.GetString(1);
                }
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = "SELECT TheMovieDbId, Source, RequestedUserId FROM MovieRequests";
                    using var rdr = cmd.ExecuteReader();
                    while (rdr.Read())
                    {
                        int tmdb = rdr.IsDBNull(0) ? 0 : rdr.GetInt32(0);
                        int src = rdr.IsDBNull(1) ? 0 : rdr.GetInt32(1);
                        string uid = rdr.IsDBNull(2) ? "" : rdr.GetString(2);
                        usersMap.TryGetValue(uid, out var uname);
                        if (tmdb > 0) movieSourceMap[tmdb] = (src == 1 ? "watchlist" : "manual", uname ?? "");
                    }
                }
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = @"SELECT t.TvDbId, c.Source, c.RequestedUserId FROM TvRequests t
                                        JOIN ChildRequests c ON c.ParentRequestId = t.Id";
                    using var rdr = cmd.ExecuteReader();
                    while (rdr.Read())
                    {
                        int tvdb = rdr.IsDBNull(0) ? 0 : rdr.GetInt32(0);
                        int src = rdr.IsDBNull(1) ? 0 : rdr.GetInt32(1);
                        string uid = rdr.IsDBNull(2) ? "" : rdr.GetString(2);
                        usersMap.TryGetValue(uid, out var uname);
                        if (tvdb > 0) tvSourceMap[tvdb] = (src == 1 ? "watchlist" : "manual", uname ?? "");
                    }
                }
            }
            catch { }

            try
            {
                using var extConn = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=C:\\ProgramData\\Ombi\\data\\OmbiExternal.db;Mode=ReadOnly;");
                extConn.Open();
                using var cmd = extConn.CreateCommand();
                cmd.CommandText = "SELECT TmdbId FROM PlexWatchlistHistory";
                using var rdr = cmd.ExecuteReader();
                while (rdr.Read())
                    if (!rdr.IsDBNull(0)) watchlistTmdb.Add(rdr.GetString(0));
            }
            catch { }

            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");
            var items = new List<Dictionary<string, object>>();

            try
            {
                var mJson = await HttpGetAsync("http://127.0.0.1:7878/api/v3/movie", radarrKey);
                using var mDoc = JsonDocument.Parse(mJson);
                foreach (var m in mDoc.RootElement.EnumerateArray())
                {
                    int tmdbId = m.TryGetProperty("tmdbId", out var tEl) ? tEl.GetInt32() : 0;
                    long sz = m.TryGetProperty("sizeOnDisk", out var sEl) && sEl.ValueKind == JsonValueKind.Number ? sEl.GetInt64() : 0;
                    bool hasFile = m.TryGetProperty("hasFile", out var hfEl) && hfEl.GetBoolean();
                    string title = m.TryGetProperty("title", out var ttEl) ? (ttEl.GetString() ?? "") : "";
                    int year = m.TryGetProperty("year", out var yEl) ? yEl.GetInt32() : 0;
                    string added = m.TryGetProperty("added", out var aEl) ? (aEl.GetString() ?? "") : "";
                    string poster = "";
                    if (m.TryGetProperty("images", out var imgs) && imgs.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var im in imgs.EnumerateArray())
                            if (im.TryGetProperty("coverType", out var ct) && ct.GetString() == "poster" && im.TryGetProperty("remoteUrl", out var ru))
                            { poster = ru.GetString() ?? ""; break; }
                    }
                    movieSourceMap.TryGetValue(tmdbId, out var info);
                    string src = !string.IsNullOrEmpty(info.source) ? info.source : (watchlistTmdb.Contains(tmdbId.ToString()) ? "watchlist" : "manual");
                    items.Add(new Dictionary<string, object> {
                        { "mediaType", "movie" }, { "externalId", tmdbId }, { "arrId", m.GetProperty("id").GetInt32() },
                        { "title", title }, { "year", year }, { "poster", poster },
                        { "sizeBytes", sz }, { "hasFile", hasFile }, { "dateAdded", added.Length >= 10 ? added.Substring(0, 10) : "" },
                        { "source", src }, { "requestedBy", info.user ?? "" }
                    });
                }
            }
            catch { }

            try
            {
                var sJson = await HttpGetAsync("http://127.0.0.1:8989/api/v3/series", sonarrKey);
                using var sDoc = JsonDocument.Parse(sJson);
                foreach (var s in sDoc.RootElement.EnumerateArray())
                {
                    int tvdbId = s.TryGetProperty("tvdbId", out var tEl) ? tEl.GetInt32() : 0;
                    int tmdbId = s.TryGetProperty("tmdbId", out var tmEl) ? tmEl.GetInt32() : 0;
                    long sz = 0;
                    int epFiles = 0, epTotal = 0;
                    if (s.TryGetProperty("statistics", out var stEl) && stEl.ValueKind == JsonValueKind.Object)
                    {
                        if (stEl.TryGetProperty("sizeOnDisk", out var szEl) && szEl.ValueKind == JsonValueKind.Number) sz = szEl.GetInt64();
                        if (stEl.TryGetProperty("episodeFileCount", out var efEl)) epFiles = efEl.GetInt32();
                        if (stEl.TryGetProperty("episodeCount", out var ecEl)) epTotal = ecEl.GetInt32();
                    }
                    string title = s.TryGetProperty("title", out var ttEl) ? (ttEl.GetString() ?? "") : "";
                    int year = s.TryGetProperty("year", out var yEl) ? yEl.GetInt32() : 0;
                    string added = s.TryGetProperty("added", out var aEl) ? (aEl.GetString() ?? "") : "";
                    string poster = "";
                    if (s.TryGetProperty("images", out var imgs) && imgs.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var im in imgs.EnumerateArray())
                            if (im.TryGetProperty("coverType", out var ct) && ct.GetString() == "poster" && im.TryGetProperty("remoteUrl", out var ru))
                            { poster = ru.GetString() ?? ""; break; }
                    }
                    tvSourceMap.TryGetValue(tvdbId, out var info);
                    string src = !string.IsNullOrEmpty(info.source) ? info.source : (tmdbId > 0 && watchlistTmdb.Contains(tmdbId.ToString()) ? "watchlist" : "manual");
                    items.Add(new Dictionary<string, object> {
                        { "mediaType", "tv" }, { "externalId", tvdbId }, { "arrId", s.GetProperty("id").GetInt32() },
                        { "title", title }, { "year", year }, { "poster", poster },
                        { "sizeBytes", sz }, { "hasFile", epFiles > 0 }, { "epProgress", $"{epFiles}/{epTotal}" },
                        { "dateAdded", added.Length >= 10 ? added.Substring(0, 10) : "" },
                        { "source", src }, { "requestedBy", info.user ?? "" }
                    });
                }
            }
            catch { }

            items = items.OrderByDescending(x => x["dateAdded"]?.ToString() ?? "").ToList();
            return Ok(items);
        }

        public class StorageDeleteRequest
        {
            public string MediaType { get; set; }
            public int Id { get; set; }
        }

        [Admin]
        [HttpPost("storage/delete")]
        public async Task<IActionResult> DeleteStorageItem([FromBody] StorageDeleteRequest req)
        {
            if (req == null || string.IsNullOrEmpty(req.MediaType) || req.Id <= 0)
                return BadRequest(new { error = "Missing mediaType or id" });
            await DeleteFromArrAsync(new[] { req });
            return Ok(await ComputeStorageStatusAsync(true));
        }

        [Admin]
        [HttpPost("storage/bulk-delete")]
        public async Task<IActionResult> BulkDeleteStorage([FromBody] List<StorageDeleteRequest> items)
        {
            if (items == null || items.Count == 0)
                return BadRequest(new { error = "No items provided" });
            await DeleteFromArrAsync(items);
            return Ok(await ComputeStorageStatusAsync(true));
        }

        private async Task DeleteFromArrAsync(IEnumerable<StorageDeleteRequest> items)
        {
            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");
            var plexToken = ReadPlexToken();
            bool refreshMovies = false, refreshTv = false;

            foreach (var req in items)
            {
                if (req == null || req.Id <= 0) continue;
                if (req.MediaType == "movie")
                {
                    using var del = new HttpRequestMessage(HttpMethod.Delete, $"http://127.0.0.1:7878/api/v3/movie/{req.Id}?deleteFiles=true&addImportExclusion=true");
                    del.Headers.Add("X-Api-Key", radarrKey);
                    await Http.SendAsync(del);
                    refreshMovies = true;
                }
                else if (req.MediaType == "tv")
                {
                    using var del = new HttpRequestMessage(HttpMethod.Delete, $"http://127.0.0.1:8989/api/v3/series/{req.Id}?deleteFiles=true&addImportListExclusion=true");
                    del.Headers.Add("X-Api-Key", sonarrKey);
                    await Http.SendAsync(del);
                    refreshTv = true;
                }
            }

            if (!string.IsNullOrEmpty(plexToken))
            {
                if (refreshMovies) try { await HttpGetAsync($"http://127.0.0.1:32400/library/sections/1/refresh?X-Plex-Token={Uri.EscapeDataString(plexToken)}"); } catch { }
                if (refreshTv) try { await HttpGetAsync($"http://127.0.0.1:32400/library/sections/2/refresh?X-Plex-Token={Uri.EscapeDataString(plexToken)}"); } catch { }
            }
        }

        public static async Task<Dictionary<string, object>> ComputeStorageStatusAsync(bool includeItems)
        {
            EnsureDataFiles();
            using var cfgDoc = JsonDocument.Parse(System.IO.File.ReadAllText(StorageConfigPath));
            var root = cfgDoc.RootElement;
            double limitGB = root.TryGetProperty("limitGB", out var lEl) ? lEl.GetDouble() : 2560.0;
            double warnPct = root.TryGetProperty("warnPct", out var wEl) ? wEl.GetDouble() : 75.0;
            double urgentPct = root.TryGetProperty("urgentPct", out var uEl) ? uEl.GetDouble() : 95.0;
            double blockPct = root.TryGetProperty("blockPct", out var bEl) ? bEl.GetDouble() : 100.0;
            long limitBytes = (long)(limitGB * 1024.0 * 1024.0 * 1024.0);

            var radarrKey = ReadApiKey(@"C:\ProgramData\Radarr\config.xml");
            var sonarrKey = ReadApiKey(@"C:\ProgramData\Sonarr\config.xml");
            var plexToken = ReadPlexToken();

            var plexStats = new Dictionary<string, (long lastViewed, int views)>(StringComparer.OrdinalIgnoreCase);
            if (includeItems && !string.IsNullOrEmpty(plexToken))
            {
                foreach (var sec in new[] { 1, 2 })
                {
                    try
                    {
                        var pxJson = await HttpGetAsync($"http://127.0.0.1:32400/library/sections/{sec}/all?X-Plex-Token={Uri.EscapeDataString(plexToken)}", null, true);
                        using var pxDoc = JsonDocument.Parse(pxJson);
                        if (pxDoc.RootElement.TryGetProperty("MediaContainer", out var mc) &&
                            mc.TryGetProperty("Metadata", out var mdArr))
                        {
                            foreach (var md in mdArr.EnumerateArray())
                            {
                                var title = md.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                                if (string.IsNullOrEmpty(title)) continue;
                                long lv = md.TryGetProperty("lastViewedAt", out var lvEl) && lvEl.ValueKind == JsonValueKind.Number ? lvEl.GetInt64() : 0;
                                int vc = 0;
                                if (md.TryGetProperty("viewCount", out var vcEl) && vcEl.ValueKind == JsonValueKind.Number) vc = vcEl.GetInt32();
                                else if (md.TryGetProperty("viewedLeafCount", out var vlEl) && vlEl.ValueKind == JsonValueKind.Number) vc = vlEl.GetInt32();
                                plexStats[$"{sec}:{title}"] = (lv, vc);
                            }
                        }
                    }
                    catch { }
                }
            }

            long usedBytes = 0;
            var items = new List<Dictionary<string, object>>();

            try
            {
                var mJson = await HttpGetAsync("http://127.0.0.1:7878/api/v3/movie", radarrKey);
                using var mDoc = JsonDocument.Parse(mJson);
                foreach (var m in mDoc.RootElement.EnumerateArray())
                {
                    long sz = m.TryGetProperty("sizeOnDisk", out var sEl) && sEl.ValueKind == JsonValueKind.Number ? sEl.GetInt64() : 0;
                    usedBytes += sz;
                    if (!includeItems || sz <= 0) continue;
                    var title = m.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                    var added = m.TryGetProperty("added", out var aEl) ? aEl.GetString() : "";
                    int extId = m.TryGetProperty("tmdbId", out var tmEl) ? tmEl.GetInt32() : 0;
                    plexStats.TryGetValue($"1:{title}", out var ps);
                    items.Add(BuildStorageItem("movie", m.GetProperty("id").GetInt32(), extId, title ?? "", sz, added ?? "", ps.lastViewed, ps.views));
                }
            }
            catch { }

            try
            {
                var sJson = await HttpGetAsync("http://127.0.0.1:8989/api/v3/series", sonarrKey);
                using var sDoc = JsonDocument.Parse(sJson);
                foreach (var s in sDoc.RootElement.EnumerateArray())
                {
                    long sz = 0;
                    if (s.TryGetProperty("statistics", out var stEl) && stEl.TryGetProperty("sizeOnDisk", out var szEl) && szEl.ValueKind == JsonValueKind.Number)
                        sz = szEl.GetInt64();
                    usedBytes += sz;
                    if (!includeItems || sz <= 0) continue;
                    var title = s.TryGetProperty("title", out var tEl) ? tEl.GetString() : "";
                    var added = s.TryGetProperty("added", out var aEl) ? aEl.GetString() : "";
                    int extId = s.TryGetProperty("tvdbId", out var tvEl) ? tvEl.GetInt32() : 0;
                    plexStats.TryGetValue($"2:{title}", out var ps);
                    items.Add(BuildStorageItem("tv", s.GetProperty("id").GetInt32(), extId, title ?? "", sz, added ?? "", ps.lastViewed, ps.views));
                }
            }
            catch { }

            if (includeItems) items = items.OrderByDescending(x => (double)x["score"]).ToList();
            double pct = limitBytes > 0 ? Math.Round((usedBytes * 100.0) / limitBytes, 2) : 0;

            return new Dictionary<string, object>
            {
                { "usedBytes", usedBytes },
                { "limitBytes", limitBytes },
                { "pct", pct },
                { "warnPct", warnPct },
                { "urgentPct", urgentPct },
                { "blockPct", blockPct },
                { "items", items }
            };
        }

        private static Dictionary<string, object> BuildStorageItem(string mediaType, int id, int externalId, string title, long sizeBytes, string addedIso, long lastViewedEpoch, int views)
        {
            var epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            var lastWatched = lastViewedEpoch > 0 ? epoch.AddSeconds(lastViewedEpoch).ToString("yyyy-MM-dd") : "";
            var dateAdded = DateTime.TryParse(addedIso, out var addedDt) ? addedDt.ToString("yyyy-MM-dd") : "";
            double daysSinceAdded = DateTime.TryParse(addedIso, out addedDt) ? Math.Max(0, (DateTime.UtcNow - addedDt.ToUniversalTime()).TotalDays) : 0;
            double daysSinceWatched = lastViewedEpoch > 0 ? Math.Max(0, (DateTime.UtcNow - epoch.AddSeconds(lastViewedEpoch)).TotalDays) : 365.0;
            double sizeGB = sizeBytes / (1024.0 * 1024.0 * 1024.0);
            double score = (sizeGB * 2.0) + (daysSinceWatched * 0.5) + (daysSinceAdded * 0.2) - (views * 5.0);

            return new Dictionary<string, object>
            {
                { "mediaType", mediaType },
                { "id", id },
                { "externalId", externalId },
                { "title", title },
                { "sizeBytes", sizeBytes },
                { "dateAdded", dateAdded },
                { "lastWatched", lastWatched },
                { "watchCount", views },
                { "score", Math.Round(score, 2) }
            };
        }
    }
}
