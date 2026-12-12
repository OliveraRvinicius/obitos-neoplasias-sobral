# =============================================================================
# Comparação estadual: mortalidade por neoplasias malignas (CID-10 C00-C97)
# Sobral no contexto dos 184 municípios do Ceará
# Projeto PET-Saúde Digital (UFC Sobral)
#
# O que este script faz:
#   1. Baixa os microdados de óbitos do SIM/DATASUS (Ceará, 2016 a 2023)
#   2. Separa os óbitos cuja causa básica é neoplasia MALIGNA (C00-C97),
#      o mesmo recorte do painel de Sobral
#   3. Conta óbitos por município de RESIDÊNCIA e por ano
#   4. Calcula a taxa bruta de mortalidade por 100 mil habitantes
#      (média anual 2019-2023 sobre a população do Censo 2022)
#   5. Salva as bases (.csv e camada no GeoPackage)
#   6. Gera o mapa interativo do Ceará com Sobral em destaque
#   7. Verifica se o campo de BAIRRO do SIM vem preenchido para Sobral
#
# Obs.: o SIM público nacional só fica consolidado com ~2 anos de atraso, por
# isso a comparação vai até 2023 (o painel de Sobral, com base municipal, vai até 2025).
# O download do SIM é grande: pode levar de 10 a 30 minutos na primeira vez.
# =============================================================================


# ---- 1. Pacotes --------------------------------------------------------------

pacotes <- c("tidyverse", "sf", "leaflet", "htmlwidgets", "htmltools",
             "sidrar", "remotes")
faltando <- pacotes[!pacotes %in% rownames(installed.packages())]
if (length(faltando) > 0) install.packages(faltando)

# microdatasus não está no CRAN: instala direto do GitHub do autor
if (!"microdatasus" %in% rownames(installed.packages())) {
  remotes::install_github("rfsaldanha/microdatasus")
}

library(tidyverse)
library(sf)
library(leaflet)
library(htmlwidgets)
library(htmltools)
library(sidrar)        # baixa tabelas do IBGE (SIDRA)
library(microdatasus)  # baixa microdados do DATASUS

options(timeout = 1200)
dir.create("dados/brutos", recursive = TRUE, showWarnings = FALSE)


# ---- 2. Parâmetros ------------------------------------------------------------

ano_inicio <- 2016
ano_fim    <- 2023          # último ano com dados consolidados do SIM
anos_taxa  <- 2019:2023     # período usado na taxa média (5 anos, mais estável)

# ATENÇÃO: no SIM o código do município tem 6 dígitos (sem o dígito verificador)
cod_sobral_6 <- "231290"
cod_sobral_7 <- "2312908"


# ---- 3. Baixar óbitos do SIM (Ceará) --------------------------------------------

arquivo_sim <- "dados/brutos/sim_do_ce.rds"

if (!file.exists(arquivo_sim)) {
  sim_ce <- fetch_datasus(
    year_start = ano_inicio, year_end = ano_fim,
    uf = "CE", information_system = "SIM-DO"
  )
  write_rds(sim_ce, arquivo_sim)   # guarda cópia para não baixar de novo
} else {
  sim_ce <- read_rds(arquivo_sim)
}


# ---- 4. Filtrar neoplasias -------------------------------------------------------
# Neoplasias malignas = C00 a C97 (todo código que começa com "C").
# Obs.: o Capítulo II inteiro (C00-D48) incluiria tumores benignos e in situ;
# não usamos aqui para ficar igual ao painel de Sobral.

neo <- sim_ce |>
  mutate(
    ano       = as.integer(str_sub(DTOBITO, 5, 8)),   # DTOBITO vem como ddmmaaaa
    CODMUNRES = as.character(CODMUNRES),
    CAUSABAS  = as.character(CAUSABAS)
  ) |>
  filter(str_detect(CAUSABAS, "^C"))

cat("Óbitos por neoplasia no CE,", ano_inicio, "-", ano_fim, ":", nrow(neo), "\n")


# ---- 5. Contagens ----------------------------------------------------------------

# Óbitos por município de residência e ano
obitos_mun_ano <- neo |>
  count(CODMUNRES, ano, name = "obitos")

# Série histórica de Sobral
serie_sobral <- obitos_mun_ano |>
  filter(CODMUNRES == cod_sobral_6) |>
  arrange(ano)
print(serie_sobral)

# Tipos de câncer mais frequentes em Sobral (3 primeiros caracteres da CID)
top_cid_sobral <- neo |>
  filter(CODMUNRES == cod_sobral_6, ano %in% anos_taxa) |>
  mutate(cid3 = str_sub(CAUSABAS, 1, 3)) |>
  count(cid3, sort = TRUE, name = "obitos")
print(head(top_cid_sobral, 10))


# ---- 6. População (Censo 2022, SIDRA tabela 4709) --------------------------------

pop_ce <- get_sidra(api = "/t/4709/n6/in n3 23/v/93/p/all") |>
  transmute(
    CD_MUN    = `Município (Código)`,
    municipio = `Município`,
    pop2022   = Valor
  )


# ---- 7. Taxa bruta de mortalidade por 100 mil hab. ------------------------------
# Taxa = (média anual de óbitos 2019-2023 / população 2022) x 100.000
# Obs.: é taxa BRUTA. Para comparar municípios com estruturas etárias
# diferentes, o ideal é a taxa PADRONIZADA por idade (próxima etapa).

taxas <- obitos_mun_ano |>
  filter(ano %in% anos_taxa) |>
  group_by(CODMUNRES) |>
  summarise(obitos_periodo = sum(obitos), .groups = "drop") |>
  mutate(obitos_media_anual = obitos_periodo / length(anos_taxa))

# Junta com a população usando os 6 primeiros dígitos do código IBGE
taxas <- pop_ce |>
  mutate(CODMUNRES = str_sub(CD_MUN, 1, 6)) |>
  left_join(taxas, by = "CODMUNRES") |>
  mutate(
    obitos_periodo     = replace_na(obitos_periodo, 0),
    obitos_media_anual = replace_na(obitos_media_anual, 0),
    taxa_100mil        = obitos_media_anual / pop2022 * 1e5
  )

taxas |> filter(CD_MUN == cod_sobral_7) |> print()


# ---- 8. Salvar bases -------------------------------------------------------------

write_csv(obitos_mun_ano, "dados/obitos_neoplasias_mun_ano_ce.csv")
write_csv(taxas,          "docs/data/taxa_neoplasias_mun_ce.csv")
write_csv(top_cid_sobral, "dados/top_cid_neoplasias_sobral_sim.csv")

# Malha de municípios do CE (IBGE 2022): baixa e descompacta se ainda não tiver
url_mun <- paste0("https://geoftp.ibge.gov.br/organizacao_do_territorio/",
                  "malhas_territoriais/malhas_municipais/municipio_2022/UFs/CE/",
                  "CE_Municipios_2022.zip")
zip_mun <- "dados/brutos/CE_Municipios_2022.zip"
if (!file.exists(zip_mun)) download.file(url_mun, zip_mun, mode = "wb")  # "wb" no Windows
unzip(zip_mun, exdir = "dados/brutos/CE_Municipios_2022")
shp_mun <- list.files("dados/brutos/CE_Municipios_2022", pattern = "\\.shp$",
                      full.names = TRUE, recursive = TRUE)[1]
mun_ce <- st_read(shp_mun, quiet = TRUE) |>
  mutate(CD_MUN = as.character(CD_MUN)) |>
  left_join(select(taxas, -municipio), by = "CD_MUN")

st_write(mun_ce, "dados/sobral_neoplasias.gpkg",
         layer = "neoplasias_municipios_ce", append = FALSE, quiet = TRUE)


# ---- 9. Mapa interativo ----------------------------------------------------------

mun_web    <- st_transform(mun_ce, 4326)
sobral_web <- filter(mun_web, CD_MUN == cod_sobral_7)

# Cores por quintis (5 faixas com o mesmo número de municípios)
paleta <- colorQuantile("Reds", domain = mun_web$taxa_100mil, n = 5)

etiquetas <- sprintf(
  "<strong>%s</strong><br/>Taxa: %s por 100 mil hab.<br/>Óbitos %d-%d: %d<br/>População 2022: %s",
  mun_web$NM_MUN,
  str_replace(as.character(round(mun_web$taxa_100mil, 1)), "\\.", ","),
  min(anos_taxa), max(anos_taxa),
  as.integer(mun_web$obitos_periodo),
  format(mun_web$pop2022, big.mark = ".", decimal.mark = ",")
) |>
  lapply(HTML)

mapa_neo <- leaflet(mun_web) |>
  addProviderTiles(providers$CartoDB.Positron) |>
  addPolygons(
    fillColor = ~paleta(taxa_100mil), fillOpacity = 0.75,
    color = "white", weight = 0.5,
    label = etiquetas,
    highlightOptions = highlightOptions(weight = 2, color = "#444444",
                                        bringToFront = TRUE)
  ) |>
  # Contorno grosso destacando Sobral
  addPolylines(data = sobral_web, color = "#08306b", weight = 3) |>
  addLegend(pal = paleta, values = ~taxa_100mil, position = "bottomright",
            title = "Taxa bruta (quintis)",
            labFormat = function(type, cuts, p) {
              paste0(round(cuts[-length(cuts)]), " a ", round(cuts[-1]))
            }) |>
  addControl(
    HTML(sprintf("<b>Mortalidade por neoplasias malignas (C00-C97), Ceará, %d-%d</b><br/>
          <small>Taxa bruta média anual por 100 mil hab. Sobral em destaque.<br/>
          Fontes: SIM/DATASUS; IBGE, Censo 2022.<br/>
          PET-Saúde Digital, UFC Sobral</small>", min(anos_taxa), max(anos_taxa))),
    position = "topleft"
  )

mapa_neo

saveWidget(mapa_neo, file = file.path(getwd(), "docs/comparacao_ceara.html"),
           selfcontained = FALSE, libdir = "lib",
           title = "Mortalidade por neoplasias - Ceará")


# ---- 10. Dá para fazer por bairro com o SIM público? ----------------------------
# O SIM tem o campo CODBAIRES (bairro de residência), mas nos arquivos públicos
# ele costuma vir vazio ou com código municipal próprio (não é o código do IBGE).
# Esta conferência mostra quanto vem preenchido para Sobral:

if ("CODBAIRES" %in% names(neo)) {
  neo |>
    filter(CODMUNRES == cod_sobral_6) |>
    summarise(
      total = n(),
      com_bairro = sum(!is.na(CODBAIRES) & str_trim(CODBAIRES) != ""),
      perc_preenchido = round(100 * com_bairro / total, 1)
    ) |>
    print()
} else {
  cat("O campo CODBAIRES não veio nos dados públicos.\n")
}

cat("Pronto! Mapa salvo em docs/comparacao_ceara.html\n")
