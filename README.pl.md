# Reip Routing · edycja desktop

Właściwy model do każdej roboty w aplikacji desktopowej [OpenCode](https://opencode.ai). Główna sesja planuje, decyduje
i sprawdza. Szukanie, planowanie, pisanie kodu i trudne problemy oddaje pomocnikom, a model dla każdego z nich wybierasz
**Ty**. Mod sprawia też, że sam agent [lepiej koduje](#lepsze-kodowanie), i pozwala wybrać, [kiedy streszczać rozmowę](#kiedy-streszczać-rozmowę).
[English version](README.md)

![Kiedy streszczać rozmowę, jak agent koduje i kto mu pomaga](docs/settings.png)

## Instalacja

Wymaga [aplikacji desktopowej OpenCode](https://opencode.ai/download) 2.7 lub nowszej i gita. Otwórz `~/.config/opencode/opencode.jsonc`
(w Windows `C:\Users\<ty>\.config\opencode\opencode.jsonc`) i dopisz mod do `plugins`:

```jsonc
{
  "plugins": ["github:melunko/opencode-routing#main"]
}
```

Uruchom OpenCode ponownie i zezwól na mod, gdy zapyta. Lepsze kodowanie działa od razu. Pomocników włączysz w **Ustawienia › Mody Reip › Reip Routing** (`/routing`), wybierając model co najmniej jednemu; mod nigdy nie wybiera modelu za Ciebie. `#main` dba o aktualizacje: OpenCode szuka nowej wersji przy
każdym starcie i raz dziennie. Żeby odinstalować, usuń ten wpis. Wszystkie trzy mody naraz: [opencode-mods](https://github.com/melunko/opencode-mods).

## Kiedy streszczać rozmowę

OpenCode czeka, aż zapełni się 85% okna modelu. Przy oknie na milion tokenów to późno i drogo. Otwórz panel **Kontekst**:
przycisk nad nim pokazuje Twoją liczbę, na początku 170 tysięcy tokenów. Kliknij go, a otworzą się ustawienia: wybierz
tam inną, wpisz własną od 50 tysięcy albo zostaw to OpenCode. Mniej znaczy taniej, ale mogą zginąć szczegóły. Liczba dotyczy wszystkich rozmów,
a liczby samego OpenCode w panelu zmienią się przy następnej wiadomości.

## Szukanie modelu po nazwie technicznej

Lupa obok modelu (`/find-model`) przyjmuje nazwę taką jak `deepseek/deepseek-v4.1-flash:nitro`, czyli zapisaną jak w OpenRouterze,
i pokazuje Twoich dostawców, którzy mają ten model, razem z cenami. Jeśli żaden nie ma końcówki, na przykład `:nitro`, mod to mówi
i proponuje model bez niej. Można to wyłączyć w ustawieniach.

## Pomocnicy

| Pomocnik | Co robi | Jaki model wybrać | Zmienia pliki |
| --- | --- | --- | --- |
| **Scout** | Znajduje rzeczy w kodzie i w internecie, w odpowiedzi podaje wiersze, które to potwierdzają | Mały i szybki | Nigdy |
| **Planner** | Obmyśla dużą zmianę i oddaje kroki, ryzyka i otwarte pytania | Taki, który dobrze rozumuje | Nigdy |
| **Worker** | Pisze kod według jasnego zlecenia, uruchamia testy i mówi, co zmienił | Dobry programista na co dzień | Tak |
| **Heavy** | Przejmuje to, co innym się nie udało, i błędy grożące utratą danych | Najmocniejszy, jaki masz | Tak |

Pomocnik bez modelu nie istnieje, a jego pracę robi główna sesja. Zacznij od Scouta: tak najbezpieczniej to wypróbować.
Możesz też wymienić pomocnika sam: „użyj scouta i znajdź…”, „daj to do heavy”.

Gdy pracują, OpenCode pokazuje ich w rozmowie. Otwórz jednego, żeby go podejrzeć albo zatrzymać.

## Ustawienia › Mody Reip › Reip Routing

- **Modele**: po jednym na pomocnika, razem z poziomem myślenia, jeśli model go ma. Szukasz po nazwie lub ID, a ceny widać, gdy podaje je dostawca.
- **Rozdaje pracę**: *gdy się opłaca* (duże poszukiwania i zmiany, drobne zostają), *kiedy tylko może* albo *tylko na moją prośbę*.
- **Pyta przed Heavy**: prośba o zgodę przy każdym starcie. Jeśli zgody akceptujesz automatycznie, rusza bez pytania.
- **Routing modeli** włączony lub wyłączony. Po wyłączeniu pomocnicy znikają, a lepsze kodowanie zostaje.

## Lepsze kodowanie

OpenCode 2 mówi modelowi o pisaniu kodu dwa zdania, nie pokazuje mu błędów po edycji i pozwala skończyć bez sprawdzenia.
**Ustawienia › Mody Reip › Reip Routing** pokazują, co dodaje ten mod. Każdą część można wyłączyć:

| Część | Co robi |
| --- | --- |
| **Zasady pracy** | Sześć krótkich zasad zamiast tych dwóch zdań: najpierw czytaj, usuń przyczynę i nic ponad prośbę, bez plików ze skryptem na jeden raz, wypróbuj tak jak użytkownik, nie ruszaj cudzych zmian, powiedz, czego nie sprawdzono. Model czyta też, co potrafi każdy podłączony serwer MCP. OpenCode pokazuje mu same nazwy i modele takie jak DeepSeek o nich zapominają |
| **Mniej zbędnego tekstu** | Ukrywa narzędzia OpenCode do obrazów i wideo, około 1000 tokenów w każdym zapytaniu, oraz skille, które Claude.ai kopiuje do `~/.claude/skills/synced`, do 3000 tokenów więcej: większość wymaga narzędzi, które ma tylko aplikacja Claude. Nadal uruchomisz je sam przez `/nazwa`. Wyłącz, gdy chcesz tworzyć obrazy |
| **Podpowiedzi w trakcie** | Po edycji agent widzi nowe błędy składni w JS, TS, Pythonie, JSON, YAML i TOML. Trzecia taka sama porażka daje sygnał, żeby zmienić podejście, a szósta runda ręcznego patrzenia na ekran i klikania sygnał, żeby napisać do tego skrypt |
| **Sprawdza na końcu** | Nic jeszcze nie pokazało, że zmieniony kod działa, albo agent nie widział zmienionego wyglądu? Dostaje jedną prośbę, żeby wypróbować to tak jak Ty, z komendami, które ma projekt. Instalacja, usuwanie i wypisanie pliku to żadne sprawdzenie |

W Windows PowerShell i Python piszą też w UTF-8, więc agent czyta ż i ó zamiast krzaków.

**Co zmierzyliśmy:** wcześniejsza wersja rozwiązała z DeepSeek V4.1 Flash 17 z 19 małych zadań, a sam OpenCode 16 z 19. To brak
mierzalnej różnicy: model i tak sam sprawdzał swoją pracę. W obecnej wersji pierwsze zapytanie miało 12 600 tokenów zamiast
18 200 na komputerze, który ma te skille z Claude.ai, i o tyle samo mniejsze jest każde następne. Gdy dostawca przepuścił
użycie narzędzia jako zwykły tekst, sam OpenCode stanął w połowie, a z modem praca została skończona. Długiej i trudnej pracy
jeszcze nie zmierzyliśmy.

## Ile to kosztuje

Pomocnicy zużywają **dodatkowe** tokeny. W naszych próbach scout zaczynał od około 3 tysięcy tokenów, a worker od około 18
tysięcy, czyli prawie tyle, co nowa rozmowa. Zasady dla głównej sesji dodają do jej zapytań mniej niż tysiąc tokenów.

Czy się to opłaci, zależy od pracy i cen. Opublikowane pomiary mówią różnie:
[Anthropic](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) podaje koszt
niższy o około jedną trzecią przy pracy większej niż jeden kontekst, ale też mniej rozwiązanych zadań, gdy kod pisze mały
model. [Inne badanie](https://arxiv.org/html/2611.33893) zmierzyło koszt 1,7 raza wyższy, gdy pomocnicy równolegle budowali
całe projekty. Największe szanse na zysk daje droga główna sesja i tani scout. Gdy główny model już jest tani, pomocnicy
zwykle tylko dodają kosztów.

**Pomocnik pracuje i kosztuje dalej także po naciśnięciu Esc i po zamknięciu okna.** Zatrzymasz go w jego rozmowie.

## Warto wiedzieć

- **Twój wybór jest pilnowany.** Pomocnik działa na modelu z ustawień, nawet gdy główna sesja poprosi o inny. Zmiana dotyczy też pomocnika, który dostaje ciąg dalszy zadania. Gdy model zniknie, nic go po cichu nie zastąpi: główna sesja powie o tym i zrobi to sama.
- **Scout i Planner mogą tylko czytać**: pliki, wyniki wyszukiwania i strony. Bez zmian w plikach, komend, narzędzi MCP i wysyłania czegokolwiek na strony, nawet gdy Twoja konfiguracja pozwala na wszystko. Tryb Plan nie uruchomi Workera ani Heavy. Pomocnicy nie uruchamiają kolejnych pomocników.
- Wbudowani agenci `explore` i `general` ustępują miejsca, gdy Scout i Worker mają modele, a wracają po wyłączeniu routingu. Pomocnicy pracujący w tej chwili się zatrzymają.
- Twoje zasady uprawnień obowiązują też pomocników. Jeśli masz już agenta o nazwie `scout`, `planner`, `worker` lub `heavy`, jego prompt zostaje, ale gdy wybierzesz tu dla niego model, obowiązują ten model i powyższe ograniczenia.
- **To, jak dobrze praca jest rozdawana, zależy od głównego modelu.** Dostaje prośbę, a nie przymus. Claude Opus 5.6 i Sonnet 5.6 oddały zmianę w ośmiu plikach, a literówkę i szybkie pytanie załatwiły same. Claude Haiku 5.5 oddał taką zmianę w dwóch próbach na trzy.
- **Sprawdzanie składni tylko czyta, niczego Twojego nie uruchamia.** Pliki Pythona sprawdza Python z PATH, resztę sam OpenCode. Błędów typów nie obejmuje: do nich agent uruchamia sprawdzenie z Twojego projektu.
- Model, któremu sam ustawisz limit w konfiguracji, zachowuje go. Model z mniejszym oknem jest streszczany wcześniej, niż wybierzesz, a `compaction.buffer` w konfiguracji przesuwa ten moment.
- **Prywatność:** sam mod niczego nigdzie nie wysyła. Pomocnik wysyła swoje zlecenie i czytane pliki do dostawcy modelu, który dla niego wybierzesz.
- Sprawdzone na Windows 11 z OpenCode 2.7.0 i modelami z OpenRoutera. Nie sprawdzone na macOS i Linuksie.
- API wtyczek aplikacji desktopowej jest jeszcze eksperymentalne, więc przyszłe wydanie może coś zepsuć.
