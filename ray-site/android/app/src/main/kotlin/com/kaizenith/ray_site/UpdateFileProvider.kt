package com.kaizenith.ray_site

import androidx.core.content.FileProvider

// Its own class, so this provider never clashes with a plugin's FileProvider in the merged manifest
class UpdateFileProvider : FileProvider()
