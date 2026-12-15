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
#   docs/data/bairros.json         polígonos + total de óbitos 2016-2025 (usado pelo site)
#   docs/data/obitos_por_area.csv  tabela para download
#   dados/sobral_neoplasias.gpkg   GeoPackage (camadas areas, obitos_por_area, serie_municipio_ano)
#   dados/areas_obitos.csv               mesma base das áreas, sem geometria (Excel)
#
# REGRA DE PROTEÇÃO (supressão de células pequenas):
#   Por área, só o total de 2016 a 2025 é publicado (nunca ano a ano).
#   Totais de 1 a 4 óbitos viram "menos de 5" (código -1 no site).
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


# ---- 3. Somar os 10 anos e aplicar a regra de proteção ---------------------------

totais <- obitos_ano |>
  group_by(area, tipo) |>
  summarise(total = sum(obitos), .groups = "drop") |>
  mutate(tot = if_else(total >= 1 & total <= 4, -1, total))   # 1 a 4 vira -1

# Conferências: os totais originais precisam bater com o município
cat("Óbitos com área mapeada:", sum(totais$total), "de", sum(serie_mun$obitos_total), "\n")
cat("Áreas com 'menos de 5':", sum(totais$tot == -1), "\n")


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
  left_join(select(totais, area, tipo, tot), by = c("nome" = "area", "tipo"))

if (file.exists("docs/data/bairros.json")) file.remove("docs/data/bairros.json")
st_write(site, "docs/data/bairros.json", driver = "GeoJSON",
         layer_options = "COORDINATE_PRECISION=5", quiet = TRUE)


# ---- 7. Tabela para download --------------------------------------------------------------

tabela <- totais |>
  transmute(area, tipo, periodo = "2016-2025",
            obitos = if_else(tot >= 0, tot, NA_real_),
            observacao = if_else(tot == -1, "menos de 5", "")) |>
  arrange(tipo, area)

write_csv(tabela, "docs/data/obitos_por_area.csv", na = "")


# ---- 8. GeoPackage e CSV das áreas ---------------------------------------------------------

areas <- poligonos |>
  left_join(select(totais, area, tipo, tot), by = c("nome" = "area", "tipo")) |>
  mutate(
    obitos_2016_2025     = if_else(tot >= 0, tot, NA_real_),
    obitos_2016_2025_obs = case_when(tipo == "contexto" ~ "sem dado (área de contexto)",
                                     tot == -1 ~ "menos de 5", TRUE ~ ""),
    # área em km², em SIRGAS 2000 / UTM 24S (EPSG 31984)
    area_km2 = round(as.numeric(st_area(st_transform(geometry, 31984))) / 1e6, 3)
  ) |>
  select(-tot)

arquivo_gpkg <- "dados/sobral_neoplasias.gpkg"
if (file.exists(arquivo_gpkg)) file.remove(arquivo_gpkg)
st_write(areas,     arquivo_gpkg, layer = "areas", quiet = TRUE)
st_write(tabela,    arquivo_gpkg, layer = "obitos_por_area", append = TRUE, quiet = TRUE)
st_write(serie_mun, arquivo_gpkg, layer = "serie_municipio_ano", append = TRUE, quiet = TRUE)

areas |> st_drop_geometry() |> write_csv("dados/areas_obitos.csv", na = "")

cat("Pronto! Arquivos do site e GeoPackage atualizados.\n")
