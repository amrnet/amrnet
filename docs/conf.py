"""Sphinx configuration."""
import os

# project information
project = "AMRnet"
copyright = "2023, The AMRnet Team"
author = "The AMRnet Team" # noqa: A001

# internationalization — ReadTheDocs sets READTHEDOCS_LANGUAGE per translation project.
# Locally, override with SPHINX_LANGUAGE=pt/es/fr.
language = os.environ.get('SPHINX_LANGUAGE', os.environ.get('READTHEDOCS_LANGUAGE', 'en'))

locale_dirs = ['locale/']
gettext_compact = False

# Supported languages for translation
supported_languages = ['en', 'es', 'fr', 'pt']
language_map = {
    'en': 'English',
    'es': 'Español (Spanish)',
    'fr': 'Français (French)',
    'pt': 'Português (Portuguese)'
}

# sphinx config
templates_path = ["_templates"]
exclude_patterns = [
    "_build",
    "locale",
    # Internal-only .md files kept in docs/ for convenience but not part
    # of the published site. Without this, myst_parser would pick them up
    # and emit "document isn't included in any toctree" warnings.
    "readthedocs-translation-guide.md",
    "translation_status.md",
    "tutorial-integration-guide.md",
    # Message drafts written for one of us to send by hand. Same reason: they
    # live here so they are versioned with the work they describe, but they are
    # not pages of the site.
    "drafts/**",
    "vaccine/**",
]
html_static_path = ["_static"]

extensions = [
    "sphinx.ext.autodoc",
    "sphinx.ext.autosummary",
    "sphinx.ext.intersphinx",
    "sphinx.ext.mathjax",
    "sphinx.ext.napoleon",
    "sphinx.ext.viewcode",
    "matplotlib.sphinxext.plot_directive",
    "myst_parser",
    "nbsphinx",
    "sphinx_copybutton",
    "sphinxext.opengraph",
]
# Tell Sphinx which file extensions to treat as source.
source_suffix = {
    ".rst": "restructuredtext",
    ".md": "markdown",
}

# Pygments style configuration
highlight_language = 'python'
highlight_options = {
    'stripnl': False
}

# Suppress syntax highlighting warnings for better build output
suppress_warnings = ['misc.highlighting_failure']

# Build-mode tagging — gates dev-only organism pages (saureus, strepneumo).
# A "dev" build is triggered by any of:
#   * sphinx-build -t dev                  (local preview)
#   * AMRNET_DOCS_DEV=1                    (env override)
#   * RTD building the development branch  (READTHEDOCS_VERSION_NAME=development)
_dev_build = (
    tags.has('dev')
    or os.environ.get('AMRNET_DOCS_DEV') == '1'
    or os.environ.get('READTHEDOCS_VERSION_NAME', '') in ('development', 'dev')
)
if _dev_build:
    tags.add('dev')
else:
    exclude_patterns.extend([
        'saureus.rst',
        'database.rst',
        'strepneumo.rst',
        'AMR_drug_data_model.md',  # internal developer reference, dev-only
    ])
    # toctree refs inside `.. only:: dev` are parsed even when hidden — silence
    # the false-positive "excluded document" / "nonexisting document" warnings
    # on the prod build. (Different warning categories are emitted for .rst vs .md
    # excluded files, so suppress the umbrella `toc` category.)
    suppress_warnings.extend(['toc.excluded', 'toc.not_readable', 'toc'])

# autodoc config
autodoc_member_order = "bysource"
autodoc_typehints = "both"
autodoc_typehints_description_target = "documented_params"

# napoleon config
napoleon_numpy_docstring = False
napoleon_include_init_with_doc = True
napoleon_use_admonition_for_examples = True
napoleon_use_ivar = True

# nbsphinx config
nbsphinx_execute_arguments = [
    "--InlineBackend.figure_formats={'svg', 'pdf'}",
    "--InlineBackend.rc=figure.dpi=96",
]
# intersphinx mapping
intersphinx_mapping = {
    "python": ("https://docs.python.org/3", None),
    "numpy": ("https://numpy.org/doc/stable/", None),
    "scipy": ("https://docs.scipy.org/doc/scipy/", None),
    "matplotlib": ("https://matplotlib.org/stable/", None),
    "shapely": ("https://shapely.readthedocs.io/en/stable/", None),
}
html_sidebars = {
    "**": [
        "sidebar/scroll-start.html",
        "sidebar/brand.html",
        "sidebar/search.html",
        "sidebar/navigation.html",
        "sidebar/ethical-ads.html",
        "sidebar/scroll-end.html",
    ]
}
# html theme
html_theme = "furo"
# html_static_path = ["../docs/_static"]
html_favicon = "../docs/_static/favicon.ico"
html_logo = "../docs/assets/amrnet-logo.png"
# html_css_files = "../docs/assets/custom.css"
html_static_path = ["_static"]
html_css_files = ["custom.css"]
html_theme_options = {
    # "light_logo": "amrnet-logo.png",  # add light mode logo
    # "dark_logo": "amrnet-logo.png",  # add dark mode logo
    "sidebar_hide_name": True,  # hide name of project in sidebar (already in logo)
    "source_repository": "https://github.com/amrnet/amrnet",
    "source_branch": "main",
    "source_directory": "docs/",
    "announcement": (
        "🌐 <b>Language:</b> "
        "<a href='https://amrnet.readthedocs.io/en/latest/'>English</a> · "
        "<a href='https://amrnet-es.readthedocs.io/es/latest/'>Español</a> · "
        "<a href='https://amrnet-fr.readthedocs.io/fr/latest/'>Français</a> · "
        "<a href='https://amrnet-pt.readthedocs.io/pt/latest/'>Português</a>"
    ),
    "footer_icons": [
        {
            "name": "GitHub",
            "url": "https://github.com/amrnet/amrnet",
            "html": """
                <svg stroke="currentColor" fill="currentColor" stroke-width="0" viewBox="0 0 16 16">
                    <path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"></path>
                </svg>
            """,
            "class": "",
        },
    ],

}
pygments_style = "sphinx"
pygments_dark_style = "monokai"
autosectionlabel_prefix_document = True
