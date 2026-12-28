# Replace punctuation symbols in Python

- Published: 2012-10-23
- Updated: 2012-05-09
- Description: An example of how to remove or replace punctuation symbols of a Python string
- Tags: python, text-processing, tips and tricks
- HTML: https://carlosvin.github.io/pr-preview/pr-155/remove-replace-punctuation-py/

Below is an explanation of how to replace punctuation symbols with whitespace in Python.

```python
import re, string

def remove_punctuation(text):
    return re.sub('[%s]' % re.escape(string.punctuation), ' ', text)
```

**Calling the previous function:**

```python
>>> remove_punctuation("El perro, de San Roque, no tiene rabo; ni nunca lo ha tenido.")
```

**We will get this output:**

```python
'El perro  de San Roque  no tiene rabo  ni nunca lo ha tenido '
```

We could make the function a little bit more generic to replace punctuation symbols with any other string.

```python
import re, string

def replace_punctuation(text, replace):
    return re.sub('[%s]' % re.escape(string.punctuation), replace, text)
```

**Calling the function to replace punctuation symbols by "[stop]":**

```python
>>> replace_punctuation(
    "El perro, de San Roque, no tiene rabo; ni nunca lo ha tenido.",
    '[stop]')

# output
'El perro[stop] de San Roque[stop] no tiene rabo[stop] ni nunca lo ha tenido[stop]'
```
