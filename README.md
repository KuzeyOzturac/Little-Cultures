# Little Cultures

A browser game about combining country flags. The library starts with 250 flags covering ISO 3166-1 countries and territories plus Kosovo.

## Play locally

Run `python3 -m http.server 8000` from this directory and open [localhost:8000](http://localhost:8000). The game needs no build step or runtime dependencies.

Drag flags from the library to the workbench. Drop one flag onto another to try a recipe. On a touchscreen, drag by the flag image. Double-click a flag on the workbench to duplicate it. Drag a flag from the workbench into the library to remove it. **Clean up** empties the workbench.

## Add recipes

Edit [recipes.txt](recipes.txt) and refresh the game.

```text
Greece + Mongolia = Turkey
```

Use the names in the flag library or an alias from the flag file. Names are case- and accent-insensitive. Ingredient order is interchangeable. Separate multiple results with `+` on the right side of `=`. The first result appears at the merge point, and extra results bounce into nearby open spots. Blank lines and lines beginning with `#` are ignored. The last valid entry for a pair takes precedence. Malformed lines and unknown flags are reported in the browser console.

## Configure flags

Edit [flags.txt](flags.txt) and refresh the game. Each row contains a unique country name, an image URL, and optional comma-separated tags.

```text
Greece | flags/gr.svg | start, Europe
Turkey | flags/tr.svg | start, alias:Türkiye
```

Image URLs can point to a file relative to the game or to an HTTP or HTTPS image. The `start` tag lists a flag at launch. Remove it to hide a flag until a recipe produces it. Discoveries last until the page is refreshed. Other tags are searchable. Use `alias:Name` to add an alternate recipe or search name and `&comma;` for a literal comma inside a tag.

## Licensing

The root [MIT license](LICENSE) covers the game code in `index.html`, `style.css`, `app.mjs`, and `audio.mjs`.

Bundled flag artwork and catalog seed data come from [flag-icons 7.5.0](https://github.com/lipis/flag-icons/tree/v7.5.0). See the [upstream MIT notice](flags/LICENSE).

KuzeyOzturac authored [the recipe catalog](recipes.txt). The catalog falls outside the game-code license.

The root license also excludes externally hosted flag images, generated audio assets in `audio/`, and `flags.txt`. Existing third-party licenses still apply to the material they cover.
