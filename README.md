![PET-Saúde Digital: Dados Visualizados](docs/img/capa-pet-saude-digital.png)

# Óbitos por neoplasias malignas em Sobral-CE, 2016 a 2025

Projeto do **PET-Saúde Digital (UFC Sobral)**. Painel interativo (Leaflet + Chart.js) com o mapa dos óbitos por câncer (CID-10 C00 a C97) de moradores de Sobral por bairro da sede e por distrito, evolução anual, perfil dos óbitos e principais causas. O repositório traz também a base de dados agregada, o GeoPackage e os scripts em R.

> Todos os dados publicados são **agregados**. Nenhum registro individual de óbito está neste repositório.

## Ver o painel

**[oliverarvinicius.github.io/obitos-neoplasias-sobral](https://oliverarvinicius.github.io/obitos-neoplasias-sobral/)**

## Estrutura

```
obitos-neoplasias-sobral/
├── docs/                         # o site (é o que o GitHub Pages publica)
│   ├── index.html, css/, js/, vendor/
│   └── data/
│       ├── bairros.json                # polígonos dos bairros e distritos + total de óbitos
│       ├── dados.json                  # dados dos gráficos (total do município)
│       ├── obitos_por_area.csv         # óbitos por área, 2016-2025
│       └── serie_municipio_ano.csv     # série anual do município
├── dados/
│   ├── sobral_neoplasias.gpkg    # GeoPackage (camadas: areas, obitos_por_area, serie_municipio_ano)
│   └── areas_obitos.csv          # mesma base das áreas, sem geometria (abre no Excel)
├── R/
│   ├── 01_base_bairros.R         # aplica a proteção de células pequenas e gera site/GeoPackage
│   └── 02_obitos_neoplasias.R    # comparação com os 184 municípios do Ceará (SIM/DATASUS)
└── obitos-neoplasias-sobral.Rproj
```

## Números da base

- 2.060 óbitos por neoplasias malignas de residentes em Sobral, 2016 a 2025.
- 1.976 (95,9%) com bairro ou distrito de residência identificado e mapeado; 84 sem localização.
- 33 bairros da sede e 16 distritos.

## Como reproduzir

1. Instale o [R](https://cran.r-project.org/) e o [RStudio](https://posit.co/download/rstudio-desktop/).
2. Abra `obitos-neoplasias-sobral.Rproj`.
3. Coloque as bases originais (por bairro e ano) em `dados/originais/` — essa pasta não vai para o GitHub. Abra `R/01_base_bairros.R` e clique em **Source**: ele recria os arquivos do site e o GeoPackage.
4. (Opcional) Rode `R/02_obitos_neoplasias.R`: baixa o SIM do Ceará e gera a taxa por município e o mapa `docs/comparacao_ceara.html`. O download demora de 10 a 30 minutos.

## Proteção de dados

Por bairro e distrito, os óbitos são publicados só como total de 2016 a 2025, nunca ano a ano. Totais de 1 a 4 aparecem como "menos de 5". A série ano a ano é mostrada apenas para o município.

## Limitações

- O mapa mostra **números absolutos**. Áreas mais populosas tendem a ter mais óbitos; para comparar áreas é preciso calcular taxas com a população de cada bairro/distrito.
- Os polígonos dos bairros foram digitalizados pela equipe e podem ter pequenas sobreposições nas divisas.

## Próximos passos

1. Calcular a taxa de mortalidade por 100 mil habitantes em cada bairro e distrito, com a população do Censo 2022.
2. Comparar Sobral com o Ceará e o Brasil pela taxa padronizada por idade.
3. Avaliar autocorrelação espacial (I de Moran) com alguma variável socioeconômica por bairro (renda, escolaridade ou outro indicador de qualidade de vida), considerando o número pequeno de áreas.

## Fontes

- BRASIL. Ministério da Saúde. **Sistema de Informações sobre Mortalidade (SIM)**. Base da Secretaria Municipal de Saúde de Sobral, extraída em 2026. Óbitos por residência, Sobral-CE, 2016-2025; 2025 preliminar. Diferença de 0,4% em relação ao TabNet/DATASUS consultado em 12/12/2026.
- IBGE. **Censo Demográfico 2022**: população residente (SIDRA, tabela 4709).
- IBGE. **Malha Municipal 2022**. Rio de Janeiro: IBGE, 2023.
- SALDANHA, R. F.; BASTOS, R. R.; BARCELLOS, C. Microdatasus: pacote para download e pré-processamento de microdados do Departamento de Informática do SUS (DATASUS). **Cadernos de Saúde Pública**, v. 35, n. 9, e00032419, 2019.

## Licença

Código sob licença MIT (arquivo `LICENSE`). Dados agregados sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br): podem ser reutilizados desde que a fonte seja citada (a confirmar com a orientação). Bibliotecas incluídas em `docs/vendor/`: Leaflet (BSD-2) e Chart.js (MIT).
