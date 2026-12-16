# Copyright (C) 2026 Tomáš Cerha <cerha@truecode.cz>
#
# This program is free software; you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation; either version 2 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program; if not, write to the Free Software
# Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA  02111-1307  USA

"""Export of LCG content to Markdown.

The output follows CommonMark with the GitHub extensions for tables and alerts
(`> [!NOTE]`).  It is primarily meant as a source for further machine
processing (such as feeding documentation to an AI), so it prefers plain and
predictable constructs over exact visual fidelity.

"""

import re

import lcg

from .export import Exporter, FileExporter


class MarkdownExporter(FileExporter, Exporter):
    """Export LCG content to Markdown.

    Block elements are exported as text ending with an empty line, inline
    elements as plain text.  The node title becomes the first level heading
    and sections become the headings of the following levels.

    Containers with one of the names in `ALERTS` (`.note`, `.tip`, `.warning`
    etc. in LCG structured text) are exported as GitHub alerts, containers
    named in `QUOTES` (`.example`) as block quotes.

    """
    _OUTPUT_FILE_EXT = 'md'

    ALERTS = {
        'note': 'NOTE',
        'tip': 'TIP',
        'important': 'IMPORTANT',
        'warning': 'WARNING',
        'caution': 'CAUTION',
    }
    """Container names exported as GitHub alerts and the corresponding alert types."""

    QUOTES = ('example',)
    """Container names exported as plain block quotes."""

    _ESCAPE_MATCHER = re.compile(r'([\\`*\[\]<|])')
    _BLANK_LINES_MATCHER = re.compile(r'\n{3,}')
    _LIST_ITEM_MATCHER = re.compile(r'(- |\d+\. )')

    class Context(Exporter.Context):

        def _init_kwargs(self, **kwargs):
            super(MarkdownExporter.Context, self)._init_kwargs(**kwargs)
            self.verbatim = False

    def escape(self, text):
        return self._ESCAPE_MATCHER.sub(r'\\\1', text)

    def text(self, context, text, lang=None, reformat=False):
        if context.verbatim:
            if reformat:
                text = self._reformat_text(context, text)
            return context.localize(text)
        return super(MarkdownExporter, self).text(context, text, lang=lang, reformat=reformat)

    def _block(self, text):
        """Return 'text' as a block followed by exactly one empty line."""
        text = text.strip('\n')
        return text + '\n\n' if text else ''

    def _indent_block(self, text, first_prefix, indentation):
        lines = text.strip('\n').split('\n')
        return '\n'.join([first_prefix + lines[0]] +
                         [indentation + line if line else '' for line in lines[1:]])

    def _inline(self, context, element):
        return ''.join(self._exported_content(context, element)).strip()

    def _exported_content(self, context, element):
        result = []
        for content in element.content():
            exported = content.export(context)
            if exported.endswith('\n\n') and result and not result[-1].endswith('\n'):
                # A block following inline content must start on a new line.
                # A list (such as a nested list after the text of a list item)
                # may follow directly, other blocks need an empty line.
                if self._LIST_ITEM_MATCHER.match(exported):
                    newlines = '\n'
                else:
                    newlines = '\n\n'
                result[-1] = result[-1].rstrip(' ') + newlines
            result.append(exported)
        return result

    def _export(self, node, context, recursive=False):
        exported = self.concat(
            self._block('# ' + node.heading().export(context)),
            node.content(context.lang()).export(context),
            *([self._export(n, context, recursive=True) for n in node.children()]
              if recursive else [])
        )
        return self._BLANK_LINES_MATCHER.sub('\n\n', exported).strip('\n') + '\n'

    # Inline elements

    def _wrap_inline(self, context, element, mark):
        # Markdown emphasis must not start or end with a space, so the spaces
        # are moved outside of the marks.
        text = ''.join(self._exported_content(context, element))
        stripped = text.strip()
        if not stripped:
            return text
        return text[:len(text) - len(text.lstrip())] + mark + stripped + mark + \
            text[len(text.rstrip()):]

    def _export_strong(self, context, element):
        return self._wrap_inline(context, element, '**')

    def _export_emphasized(self, context, element):
        return self._wrap_inline(context, element, '*')

    def _export_code(self, context, element):
        with lcg.attribute_value(context, 'verbatim', True):
            text = self._inline(context, element)
        mark = '``' if '`' in text else '`'
        return mark + text + mark if text else ''

    def _export_new_line(self, context, element):
        return '\\\n'

    def _export_horizontal_separator(self, context, element, width=None):
        return self._block('---')

    def _export_new_page(self, context, element):
        return ''

    def _export_table_of_contents(self, context, element):
        # The table of contents is useless in a plain text document.
        return ''

    def _export_link(self, context, element):
        target = element.target(context)
        label = self._inline(context, element)
        if not label:
            if isinstance(target, (lcg.ContentNode, lcg.Section)):
                label = target.heading().export(context)
            elif isinstance(target, lcg.Resource):
                label = self.escape(target.title() or target.filename())
            elif isinstance(target, element.ExternalTarget):
                label = self.escape(target.title() or target.uri())
        uri = context.uri(target)
        if not uri:
            return label
        return '[%s](%s)' % (label, uri.replace(' ', '%20').replace(')', '%29'))

    def _export_inline_image(self, context, element):
        image = element.image(context)
        title = element.title() or image.title() or ''
        descr = element.descr() or image.descr()
        if descr:
            title = title + ': ' + descr if title else descr
        return '![%s](%s)' % (self.escape(title), context.uri(image))

    # Block elements

    def _export_paragraph(self, context, element):
        return self._block(''.join(self._exported_content(context, element)).strip())

    def _export_container(self, context, element):
        exported = ''.join(self._exported_content(context, element))
        if not isinstance(element, (lcg.Paragraph, lcg.Heading)):
            names = element.names()
            alert = next((self.ALERTS[name] for name in names if name in self.ALERTS), None)
            if alert or any(name in self.QUOTES for name in names):
                label = element.label() if hasattr(element, 'label') else None
                if label:
                    exported = self._block('**' + self.escape(label) + '**') + exported
                lines = self._block(exported).strip('\n').split('\n')
                return self._block('\n'.join((['> [!%s]' % alert] if alert else []) +
                                             ['> ' + line if line else '>' for line in lines]))
        return exported

    def _export_section(self, context, element):
        level = len(element.section_path()) + 1
        context.position_info.append(element.title())
        try:
            heading = element.heading().export(context).strip()
            return self.concat(self._block('#' * level + ' ' + heading),
                               ''.join(self._exported_content(context, element)))
        finally:
            context.position_info.pop()

    def _export_preformatted_text(self, context, element):
        text = element.text()
        fence = '````' if '```' in text else '```'
        return self._block(fence + '\n' + text.strip('\n') + '\n' + fence)

    def _export_quotation(self, context, element):
        exported = self._block(''.join(self._exported_content(context, element)))
        source = element.source()
        uri = element.uri()
        if source or uri:
            exported += '— ' + ' '.join(self.escape(x) for x in (source, uri and '<%s>' % uri) if x)
        return self._block('\n'.join('> ' + line if line else '>'
                                     for line in exported.strip('\n').split('\n')))

    def _export_itemized_list(self, context, element, lang=None):
        numbering = element.order()
        items = []
        with lcg.attribute_value(context, 'list_level', context.list_level + 1):
            for n, item in enumerate(element.content(), 1):
                if numbering:
                    prefix = '%d. ' % n
                else:
                    prefix = '- '
                items.append(self._indent_block(item.export(context), prefix, ' ' * len(prefix)))
        return self._block('\n'.join(items))

    def _export_definition_list(self, context, element):
        items = []
        with lcg.attribute_value(context, 'list_level', context.list_level + 1):
            for dt, dd in element.content():
                term = dt.export(context).strip()
                if not term.startswith('**'):
                    term = '**' + term + '**'
                description = dd.export(context).strip('\n')
                if description:
                    # LCG field labels usually include the colon already.
                    separator = ' ' if term.rstrip('*').endswith(':') else ': '
                    text = term + separator + description
                else:
                    text = term
                items.append(self._indent_block(text, '- ', '  '))
        return self._block('\n'.join(items))

    def _export_field_set(self, context, element):
        return self._export_definition_list(context, element)

    # Tables

    def _export_table(self, context, element):
        rows = [row for row in element.content() if isinstance(row, lcg.TableRow)]
        if not rows:
            return ''
        exported = [[self._table_cell(context, cell) for cell in row.content()] for row in rows]
        n_cells = max(len(row) for row in exported)
        exported = [row + [''] * (n_cells - len(row)) for row in exported]
        if all(isinstance(c, lcg.TableHeading) for c in rows[0].content()):
            heading, body = exported[0], exported[1:]
        else:
            heading, body = [''] * n_cells, exported

        def line(cells):
            return '| ' + ' | '.join(cells) + ' |'
        return self._block('\n'.join([line(heading), line(['---'] * n_cells)] +
                                     [line(row) for row in body]))

    def _table_cell(self, context, cell):
        text = cell.export(context).strip('\n')
        return re.sub(r'\n+', '<br>', text)
