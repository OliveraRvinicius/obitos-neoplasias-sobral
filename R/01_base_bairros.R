# =============================================================================
# Base espacial dos óbitos por neoplasias malignas (C00-C97) em Sobral-CE,
# com proteção contra reidentificação
# Projeto PET-Saúde Digital (UFC Sobral)
#
# ENTRADA (ficam só no seu computador, NÃO vão para o GitHub; ver .gitignore):
#   dados/originais/bairros_anual.json        polígonos + óbitos por ano
#   dados/originais/obitos_por_area_ano.csv   óbitos por área (bairro/distrito) e ano
#
# SAÍDA (estas sim são publicadas):
#   docs/data/bairros.json               polígonos + óbitos por quinquênio (usado pelo site)
#   docs/data/obitos_por_area_periodo.csv  tabela para download
#   dados/sobral_neoplasias.gpkg         GeoPackage (camadas areas, obitos_por_area_periodo,
#                                        serie_municipio_ano)
#   dados/areas_obitos.csv               mesma base das áreas, sem geometria (Excel)
#
# REGRA DE PROTEÇÃO (supressão de células pequenas):
#   1. Por área, os óbitos são somados em 2016-2020, 2021-2025 e no total.
#   2. Valores de 1 a 4 viram "menos de 5" (código -1 no site).
#   3. Supressão complementar: se um quinquênio tem menos de 5 e o outro não,
#      o outro também é escondido (código -2), senão daria para calcular o
#      pequeno fazendo total menos o grande.
#   4. Se os dois quinquênios têm menos de 5 e o total só pode vir de uma
#      combinação (ex.: 8 = 4 + 4), o total também é escondido.
#
# Como rodar: abra o .Rproj no RStudio, abra este arquivo e clique em "Source".
# =============================================================================


# ---- 1. Pacotes --------------------------------------------------------------

pacotes <- c("tidyverse", "sf")
faltando <- pacotes[!pacotes %in% rownames(installed.packages())]
if (length(faltando) > 0) install.packages(faltando)

library(tidyverse)  # leitura e manipulação de tabelas
library(sf)         # dados espaciais


# ---- 2. Ler os arquivos originais ------------------------------------------------

poligonos   <- st_read("dados/originais/bairros_anual.json", quiet = TRUE) |>
  select(id, nome, tipo)                     # fica só com a identificação
obitos_ano  <- read_csv("dados/originais/obitos_por_area_ano.csv", show_col_types = FALSE)
serie_mun   <- read_csv("docs/data/serie_municipio_ano.csv", show_col_types = FALSE)


# ---- 3. Somar por quinquênio -------------------------------------------------------

quinq <- obitos_ano |>
  mutate(periodo = if_else(ano <= 2020, "q1", "q2")) |>
  group_by(area, tipo, periodo) |>
  summarise(obitos = sum(obitos), .groups = "drop") |>
  pivot_wider(names_from = periodo, values_from = obitos, values_fill = 0) |>
  mutate(total = q1 + q2)


# ---- 4. Aplicar a regra de proteção -------------------------------------------------

codigo <- function(v) if_else(v >= 1 & v <= 4, -1, v)   # 1 a 4 vira -1

# Quantas combinações (a, b), com a e b entre 1 e 4, somam o total?
n_combinacoes <- function(total) map_int(total, \(t) sum((t - 1:4) %in% 1:4))

quinq <- quinq |>
  mutate(
    p1  = codigo(q1),
    p2  = codigo(q2),
    tot = codigo(total),
    # regra 3: supressão complementar
    p2  = if_else(p1 == -1 & p2 >= 5, -2, p2),
    p1  = if_else(p2 == -1 & p1 >= 5, -2, p1),
    # regra 4: total que só tem uma combinação possível
    tot = if_else(p1 == -1 & p2 == -1 & tot >= 5 & n_combinacoes(total) == 1, -2, tot)
  )

# Conferências: os totais originais precisam bater com o município
cat("Óbitos com área mapeada:", sum(quinq$total), "de", sum(serie_mun$obitos_total), "\n")
cat("Áreas com algum valor protegido:", sum(quinq$p1 < 0 | quinq$p2 < 0 | quinq$tot < 0), "\n")


# ---- 5. Corrigir geometrias -----------------------------------------------------------
# O polígono "Sede (distrito)" tem uma autointerseção. st_make_valid() conserta,
# st_collection_extract() deixa só polígonos e st_cast() padroniza o tipo.

poligonos <- poligonos |>
  st_make_valid() |>
  st_collection_extract("POLYGON") |>
  group_by(id, nome, tipo) |>
  summarise(.groups = "drop") |>
  st_cast("MULTIPOLYGON")


# ---- 6. Arquivo do site (docs/data/bairros.json) ----------------------------------------

site <- poligonos |>
  left_join(select(quinq, area, tipo, p1, p2, tot), by = c("nome" = "area", "tipo"))

if (file.exists("docs/data/bairros.json")) file.remove("docs/data/bairros.json")
st_write(site, "docs/data/bairros.json", driver = "GeoJSON",
         layer_options = "COORDINATE_PRECISION=5", quiet = TRUE)


# ---- 7. Tabela para download --------------------------------------------------------------

observacao <- function(v) case_when(v == -1 ~ "menos de 5",
                                    v == -2 ~ "não divulgado (protege outra célula)",
                                    TRUE ~ "")

tabela <- quinq |>
  select(area, tipo, `2016-2020` = p1, `2021-2025` = p2, `2016-2025` = tot) |>
  pivot_longer(-c(area, tipo), names_to = "periodo", values_to = "codigo") |>
  mutate(obitos = if_else(codigo >= 0, codigo, NA_real_),
         observacao = observacao(codigo)) |>
  select(-codigo)

write_csv(tabela, "docs/data/obitos_por_area_periodo.csv", na = "")


# ---- 8. GeoPackage e CSV das áreas ---------------------------------------------------------

areas <- poligonos |>
  left_join(select(quinq, area, tipo, p1, p2, tot), by = c("nome" = "area", "tipo")) |>
  mutate(
    obitos_2016_2020     = if_else(p1 >= 0, p1, NA_real_),
    obitos_2016_2020_obs = observacao(p1),
    obitos_2021_2025     = if_else(p2 >= 0, p2, NA_real_),
    obitos_2021_2025_obs = observacao(p2),
    obitos_2016_2025     = if_else(tot >= 0, tot, NA_real_),
    obitos_2016_2025_obs = observacao(tot),
    # área em km², em SIRGAS 2000 / UTM 24S (EPSG 31984)
    area_km2 = round(as.numeric(st_area(st_transform(geometry, 31984))) / 1e6, 3)
  ) |>
  select(-p1, -p2, -tot)

arquivo_gpkg <- "dados/sobral_neoplasias.gpkg"
if (file.exists(arquivo_gpkg)) file.remove(arquivo_gpkg)
st_write(areas,     arquivo_gpkg, layer = "areas", quiet = TRUE)
st_write(tabela,    arquivo_gpkg, layer = "obitos_por_area_periodo", append = TRUE, quiet = TRUE)
st_write(serie_mun, arquivo_gpkg, layer = "serie_municipio_ano", append = TRUE, quiet = TRUE)

areas |> st_drop_geometry() |> write_csv("dados/areas_obitos.csv", na = "")

cat("Pronto! Arquivos do site e GeoPackage atualizados.\n")
