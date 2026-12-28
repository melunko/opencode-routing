# opencode-routing

Właściwy model do każdej roboty w [OpenCode](https://opencode.ai). Główna sesja planuje, decyduje i sprawdza. Szukanie,
planowanie, pisanie kodu i trudne problemy oddaje pomocnikom, a model dla każdego z nich wybierasz **Ty**. [English version](README.md)

![Mapa: kto co robi i na jakim modelu](docs/routing.png)

## Instalacja

Wymaga OpenCode 2.6 lub nowszego.

```sh
opencode plugin add github:melunko/opencode-routing
```

Uruchom OpenCode ponownie, wpisz `/routing` i wybierz model przynajmniej dla jednego pomocnika. Do tego czasu nic się nie
zmienia. Mod nigdy nie wybiera modelu za Ciebie.

## Pomocnicy

| Pomocnik | Co robi | Jaki model wybrać | Zmienia pliki |
| --- | --- | --- | --- |
| **Scout** | Znajduje rzeczy w kodzie i w internecie, w odpowiedzi podaje wiersze, które to potwierdzają | Mały i szybki | Nigdy |
| **Planner** | Obmyśla dużą zmianę i oddaje kroki, ryzyka i otwarte pytania | Taki, który dobrze rozumuje | Nigdy |
| **Worker** | Pisze kod według jasnego zlecenia, uruchamia testy i mówi, co zmienił | Dobry programista na co dzień | Tak |
| **Heavy** | Przejmuje to, co innym się nie udało, i błędy grożące utratą danych | Najmocniejszy, jaki masz | Tak |

Pomocnik bez modelu nie istnieje, a jego pracę robi główna sesja. Zacznij od Scouta: tak najbezpieczniej to wypróbować.
Możesz też wymienić pomocnika sam: „użyj scouta i znajdź…”, „daj to do heavy”.

Gdy pomocnicy pracują, widzisz, który model co robi. Kliknij wiersz, żeby podejrzeć pracę, albo ją zatrzymaj:

```
→ Scout · DeepSeek V4.1 Flash · Find settings normalization  ■ zatrzymaj
→ Worker · Claude Haiku 5.5 · medium · Add the id check  ■ zatrzymaj
```

## `/routing`

- **Modele**: po jednym na pomocnika, razem z poziomem myślenia, jeśli model go ma. Szukasz po nazwie, dostawcy lub ID, a ceny widać, gdy podaje je dostawca. Pierwszy wiersz otwiera zwykłą listę OpenCode dla głównej sesji.
- **W tej rozmowie**: ile razy pracował każdy pomocnik i ile to kosztowało.
- **Rozdaje pracę**: *gdy się opłaca* (duże poszukiwania i zmiany, drobne zostają), *kiedy tylko może* albo *tylko na moją prośbę*.
- **Pyta przed Heavy**: prośba o zgodę przy każdym starcie. Jeśli zgody akceptujesz automatycznie, rusza bez pytania.
- **Routing** włączony lub wyłączony oraz język, polski lub angielski.

## Ile to kosztuje

Pomocnicy zużywają **dodatkowe** tokeny. W naszych próbach scout zaczynał od około 3 tysięcy tokenów, a worker od około 18
tysięcy, czyli prawie tyle, co nowa rozmowa. Zasady dla głównej sesji dodają do jej zapytań mniej niż tysiąc tokenów.

Czy się to opłaci, zależy od pracy i cen. Opublikowane pomiary mówią różnie:
[Anthropic](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) podaje koszt
niższy o około jedną trzecią przy pracy większej niż jeden kontekst, ale też mniej rozwiązanych zadań, gdy kod pisze mały
model. [Inne badanie](https://arxiv.org/html/2611.33893) zmierzyło koszt 1,7 raza wyższy, gdy pomocnicy równolegle budowali
całe projekty. Największe szanse na zysk daje droga główna sesja i tani scout. Gdy główny model już jest tani, pomocnicy
zwykle tylko dodają kosztów.

**Pomocnik pracuje i kosztuje dalej także po naciśnięciu Esc i po zamknięciu okna.** Użyj *zatrzymaj* w jego wierszu.

## Warto wiedzieć

- **Twój wybór jest pilnowany.** Pomocnik działa na modelu z `/routing`, nawet gdy główna sesja poprosi o inny. Zmiana dotyczy też pomocnika, który dostaje ciąg dalszy zadania. Gdy model zniknie, nic go po cichu nie zastąpi: główna sesja powie o tym i zrobi to sama.
- **Scout i Planner nie mogą zmieniać plików ani uruchamiać komend**, nawet gdy Twoja konfiguracja pozwala na wszystko. Tryb Plan nie uruchomi Workera ani Heavy. Pomocnicy nie uruchamiają kolejnych pomocników.
- Wbudowani agenci `explore` i `general` ustępują miejsca, gdy Scout i Worker mają modele, a wracają po wyłączeniu moda. Pomocnicy pracujący w tej chwili się zatrzymają.
- Twoje zasady uprawnień obowiązują też pomocników. Jeśli masz już agenta o nazwie `scout`, `planner`, `worker` lub `heavy`, jego prompt zostaje, ale gdy wybierzesz tu dla niego model, obowiązują ten model i powyższe ograniczenia.
- **To, jak dobrze praca jest rozdawana, zależy od głównego modelu.** Dostaje prośbę, a nie przymus. Claude Opus 5.6 i Sonnet 5.6 oddały zmianę w ośmiu plikach, a literówkę i szybkie pytanie załatwiły same. Claude Haiku 5.5 oddał taką zmianę w dwóch próbach na trzy.
- **Prywatność:** sam mod niczego nigdzie nie wysyła. Pomocnik wysyła swoje zlecenie i czytane pliki do dostawcy modelu, który dla niego wybierzesz.
- Sprawdzone na Windows 11 z OpenCode 2.6.7 i modelami z OpenRoutera. Nie sprawdzone na macOS i Linuksie.

Odinstalowanie: `opencode plugin remove github:melunko/opencode-routing`
