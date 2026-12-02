<!--
  Content of the Information page (information.html).

  How to edit:
  - Every "## Heading" starts a new white card on the page.
  - Normal Markdown works: **bold**, *italic*, lists, [links](https://example.com), tables.
  - Images: put the file in info/images/ and write
        ![Short description](images/my-figure.png)
  - Formulas: write LaTeX, rendered by MathJax.
        Inline:     $H_{m0} = 4\sqrt{m_0}$
        Own line:   $$m_0 = \int_0^\infty E(f)\,df$$
        Numbered:   \begin{equation} E = mc^2 \label{eq:energy} \end{equation}
                    and refer to it with \eqref{eq:energy}
        A normal dollar sign: \$
  - References: add the BibTeX entry to info/references.bib, then cite it
    with its key: [@bauer2015] or several at once: [@bauer2015; @glahn1972].
    Citations become numbers [1], [2]... and a "References" card with only
    the cited works is added at the bottom of the page automatically.
-->

## Introduction

There are several common approaches to forecasting waves. One popular method is Numerical Weather Prediction (NWP). It works by mathematically modeling the physical processes in the oceans and atmosphere to predict their future state based on current measurements. From the moment they were first adopted in the '60s, their accuracy has seen tremendous improvements. 

However, these models are not perfect. Due to the chaotic nature of weather systems the models become more unreliable the more the lead time increases. The limited fidelity of an NWP is another source of prediction error, resulting in approximation errors (or biases) that grow with time. 

Model Output Statistics (MOS) is a method that can reduce model bias. By combining archived forecasts with real measurement data, patterns in model bias can be distilled and corrected. This can dramatically improve the accuracy of an NWP with only a fraction of the computational power needed.

In this project, the output of a numerical wave prediction model is improved by using MOS based on local wave measurements.

## Data

This project uses 2 data sources. The Global Forecasting System Wave (GFS-Wave) dataset is the output of an NWP. RijksWaterStaat buoy (RWS buoy) is a set of data measured by buoys around the coastal region of the netherlands.

### GFS-Wave

GFS-Wave is a global wave forecast running on the WaveWatch III wave model. Since waves are a product of wind blowing over water, the model needs a wind forecast that 'forces' the waves. In the case of GFS-Wave, it is forced by the winds of the GFS atmospheric model. The output of the model is in an evenly spaced grid. The dataset available to the public contains the following variables of interest (on each grid node):

| Variable | Level | Description | Unit |
|----------|-------|-------------|------|
| HTSGW | surface | Significant wave height | m |
| PERPW | surface | Peak period | s |
| DIRPW | surface | Peak direction | ° |
| UGRD | surface | 10 m wind forcing, east–west component | m/s |
| VGRD | surface | 10 m wind forcing, north–south component | m/s |
| WVHGT | surface | Wind sea partition: height | m |
| WVPER | surface | Wind sea partition: period | s |
| WVDIR | surface | Wind sea partition: direction | ° |
| SWELL | 1, 2, 3 in sequence | Swell partitions: height | m |
| SWPER | 1, 2, 3 in sequence | Swell partitions: period | s |
| SWDIR | 1, 2, 3 in sequence | Swell partitions: direction | ° |

The swell partitions are numbered by energy: "1 in sequence" is the most energetic, so the order can swap between time steps. The variables WIND and WDIR in the dataset are the same wind as UGRD/VGRD, given as speed and direction.

### RWS Buoy

The waves in the coastal region of the Netherlands are measured by buoys deployed by Rijkswaterstaat. These buoys measure (along other variables) the wavestate of the sea. The wave state is represented by a wave energy spectrum. 

<figure>
<img src="images/golfmeetboei23.jpg" alt="A wave measurement buoy" style="max-width: 600px">
<figcaption>A Rijkswaterstaat wave measurement buoy [@RijkswaterstaatBuoys].</figcaption>
</figure>

<figure>
<img src="images/measured_spectrum_example.png" alt="Measured wave spectrum at Schulpengat on 4 December 2025, 12:00 UTC" style="max-width: 600px">
<figcaption>Example of a measured wave spectrum at Schulpengat. The curve shows the energy per frequency bin. The arrows along the top show where the waves at each frequency travel to (north is up).</figcaption>
</figure>

## Method

